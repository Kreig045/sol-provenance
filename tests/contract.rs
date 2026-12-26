use anchor_lang::error::ErrorCode;
use anchor_lang::prelude::{AccountInfo, Clock, Pubkey, Rent};
use anchor_lang::solana_program::{
    bpf_loader_upgradeable::{self as loader, UpgradeableLoaderState},
    program_error::ProgramError,
    sysvar,
};
use anchor_lang::{
    system_program, AccountDeserialize, AccountSerialize, Accounts, Discriminator, InstructionData,
    Space, ToAccountInfo, ToAccountMetas,
};
use litesvm::{types::TransactionResult, LiteSVM};
use sol_provenance::{
    accounts, instruction, ApproveRelease, CancelReleaseApproval, DemoUpgradeApproval,
    DemoUpgradeError, ExecuteReleaseUpgrade, ProvenanceError, Release, ReleaseApproval,
    ReleaseAttestation, Repository, Revocation, UpgradeGuardConfig, ID,
};
use solana_keypair::Keypair;
use solana_sha256_hasher::hash;
use solana_signer::Signer;
use solana_transaction::Transaction;
use solana_transaction_error::TransactionError;
use std::path::Path;

const TEST_BALANCE: u64 = 100_000_000;
const ANCHOR_SLOT: u64 = 42;
const REVOCATION_SLOT: u64 = 43;
const ANCHOR_TIMESTAMP: i64 = 1_790_000_000;
const REPOSITORY_BYTES: usize = 730;
const UPGRADE_GUARD_CONFIG_BYTES: usize = 597;
const RELEASE_BYTES: usize = 167;
const RELEASE_APPROVAL_BYTES: usize = 675;
const REVOCATION_BYTES: usize = 80;

struct UpgradeTarget {
    program: Pubkey,
    program_data: Pubkey,
    authority: Pubkey,
    executable_len: u32,
}

fn load_program() -> LiteSVM {
    let mut svm = LiteSVM::new();
    let binary =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../target/deploy/sol_provenance.so");
    assert!(
        binary.is_file(),
        "Run `cargo build-sbf --tools-version v1.52 -- --locked` before testing"
    );
    svm.add_program_from_file(ID, binary).unwrap();
    svm
}

fn load_upgrade_target(svm: &mut LiteSVM, repository: Pubkey) -> UpgradeTarget {
    let program = Pubkey::new_unique();
    let program_data = loader::get_program_data_address(&program);
    let (authority, _) = Pubkey::find_program_address(
        &[b"demo-upgrade", repository.as_ref(), program.as_ref()],
        &ID,
    );

    let mut program_account = svm.get_account(&ID).unwrap();
    let mut program_data_account = program_account.clone();
    program_data_account.owner = loader::ID;
    program_data_account.executable = false;
    program_data_account.data = bincode::serialize(&UpgradeableLoaderState::ProgramData {
        slot: 0,
        upgrade_authority_address: Some(authority),
    })
    .unwrap();
    program_data_account
        .data
        .extend_from_slice(&program_account.data);
    let executable_len = program_account.data.len().try_into().unwrap();
    svm.set_account(program_data, program_data_account).unwrap();

    program_account.owner = loader::ID;
    program_account.data = bincode::serialize(&UpgradeableLoaderState::Program {
        programdata_address: program_data,
    })
    .unwrap();
    svm.set_account(program, program_account).unwrap();
    UpgradeTarget {
        program,
        program_data,
        authority,
        executable_len,
    }
}

fn advance_deployment_slot(program_data: &mut [u8]) {
    let mut state = bincode::deserialize(program_data).unwrap();
    let UpgradeableLoaderState::ProgramData { slot, .. } = &mut state else {
        panic!("Expected ProgramData");
    };
    *slot += 1;
    bincode::serialize_into(program_data, &state).unwrap();
}

fn fund_signer(svm: &mut LiteSVM) -> Keypair {
    let signer = Keypair::new();
    svm.airdrop(&signer.pubkey(), TEST_BALANCE).unwrap();
    signer
}

fn set_clock(svm: &mut LiteSVM, slot: u64, unix_timestamp: i64) {
    svm.set_sysvar(&Clock {
        slot,
        unix_timestamp,
        ..Clock::default()
    });
}

fn repository_address(authority: &Pubkey, repo_id_hash: &[u8; 32]) -> Pubkey {
    Pubkey::find_program_address(&[b"repo", authority.as_ref(), repo_id_hash], &ID).0
}

fn release_address(repository: &Pubkey, release_index: u64) -> Pubkey {
    Pubkey::find_program_address(
        &[
            b"release",
            repository.as_ref(),
            &release_index.to_le_bytes(),
        ],
        &ID,
    )
    .0
}

fn revocation_address(repository: &Pubkey, revoked_key: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[b"revocation", repository.as_ref(), revoked_key.as_ref()],
        &ID,
    )
    .0
}

fn send(
    svm: &mut LiteSVM,
    payer: &Keypair,
    accounts: impl ToAccountMetas,
    instruction: impl InstructionData,
) -> TransactionResult {
    svm.expire_blockhash();
    let transaction = Transaction::new_signed_with_payer(
        &[anchor_lang::solana_program::instruction::Instruction {
            program_id: ID,
            accounts: accounts.to_account_metas(None),
            data: instruction.data(),
        }],
        Some(&payer.pubkey()),
        &[payer],
        svm.latest_blockhash(),
    );
    svm.send_transaction(transaction)
}

fn read_account<Record: AccountDeserialize>(svm: &LiteSVM, address: Pubkey, size: usize) -> Record {
    let account = svm.get_account(&address).unwrap();
    assert_eq!(account.owner, ID);
    assert_eq!(account.data.len(), size);
    Record::try_deserialize(&mut account.data.as_slice()).unwrap()
}

fn assert_program_error(result: TransactionResult, expected_code: impl Into<u32>) {
    let failure = result.unwrap_err();
    assert!(
        matches!(failure.err, TransactionError::InstructionError(0, error)
            if error == anchor_lang::solana_program::instruction::error::InstructionError::Custom(expected_code.into())),
        "{:#?}",
        failure.meta.logs,
    );
}

fn initialize_repository(
    svm: &mut LiteSVM,
    authority: &Keypair,
    configuration: instruction::InitRepo,
) -> (Pubkey, TransactionResult) {
    let repository = repository_address(&authority.pubkey(), &configuration.repo_id_hash);
    let account_metas = accounts::InitRepo {
        authority: authority.pubkey(),
        repository,
        system_program: system_program::ID,
    };
    (
        repository,
        send(svm, authority, account_metas, configuration),
    )
}

fn repository_configuration(
    repo_id: &str,
    maintainers: Vec<Pubkey>,
    threshold: u8,
) -> instruction::InitRepo {
    instruction::InitRepo {
        repo_id_hash: hash(repo_id.as_bytes()).to_bytes(),
        repo_id: repo_id.to_owned(),
        maintainers,
        threshold,
    }
}

fn build_release_accounts(
    repository: Pubkey,
    signer: Pubkey,
    release_index: u64,
) -> accounts::AnchorRelease {
    accounts::AnchorRelease {
        signer,
        repository,
        signer_revocation: revocation_address(&repository, &signer),
        release: release_address(&repository, release_index),
        system_program: system_program::ID,
    }
}

fn build_attestation() -> ReleaseAttestation {
    ReleaseAttestation {
        merkle_root: hash(b"signed manifest bundle").to_bytes(),
        commit_count: 5,
        ai_bps: 6_000,
        artifact_hash: Some(hash(b"release artifact").to_bytes()),
    }
}

fn revoke_key(
    svm: &mut LiteSVM,
    repository: Pubkey,
    authority: &Keypair,
    revoked_key: Pubkey,
) -> TransactionResult {
    send(
        svm,
        authority,
        accounts::RevokeKey {
            authority: authority.pubkey(),
            repository,
            revocation: revocation_address(&repository, &revoked_key),
            system_program: system_program::ID,
        },
        instruction::RevokeKey { revoked_key },
    )
}

#[test]
fn anchors_sequential_attestations_with_slot_and_optional_artifact() {
    let mut svm = load_program();
    let authority = fund_signer(&mut svm);
    let publisher = fund_signer(&mut svm);
    let second_publisher = fund_signer(&mut svm);
    let repo_id = "proof-of-work-історія";
    let configuration = repository_configuration(
        repo_id,
        vec![publisher.pubkey(), second_publisher.pubkey()],
        2,
    );
    let (repository_address, result) = initialize_repository(&mut svm, &authority, configuration);
    result.unwrap();

    let repository = read_account::<Repository>(&svm, repository_address, REPOSITORY_BYTES);
    assert_eq!(repository.authority, authority.pubkey());
    assert_eq!(repository.repo_id, repo_id);
    assert_eq!(repository.repo_id_hash, hash(repo_id.as_bytes()).to_bytes());
    assert_eq!(
        repository.maintainers,
        [publisher.pubkey(), second_publisher.pubkey()]
    );
    assert_eq!(repository.threshold, 2);
    assert_eq!(repository.release_count, 0);

    set_clock(&mut svm, ANCHOR_SLOT, ANCHOR_TIMESTAMP);
    for release_index in 0..=1 {
        let release_accounts =
            build_release_accounts(repository_address, publisher.pubkey(), release_index);
        let release_address = release_accounts.release;
        let mut attestation = build_attestation();
        if release_index == 1 {
            attestation.artifact_hash = None;
        }
        send(
            &mut svm,
            &publisher,
            release_accounts,
            instruction::AnchorRelease {
                release_index,
                attestation: attestation.clone(),
            },
        )
        .unwrap();

        let release = read_account::<Release>(&svm, release_address, RELEASE_BYTES);
        assert_eq!(release.repository, repository_address);
        assert_eq!(release.release_index, release_index);
        assert_eq!(release.attestation.merkle_root, attestation.merkle_root);
        assert_eq!(release.attestation.commit_count, attestation.commit_count);
        assert_eq!(release.attestation.ai_bps, attestation.ai_bps);
        assert_eq!(release.attestation.artifact_hash, attestation.artifact_hash);
        assert_eq!(release.signer, publisher.pubkey());
        assert_eq!(release.slot, ANCHOR_SLOT);
        assert_eq!(release.timestamp, ANCHOR_TIMESTAMP);
    }
    assert_eq!(
        read_account::<Repository>(&svm, repository_address, REPOSITORY_BYTES).release_count,
        2
    );
}

#[test]
fn validates_repository_id_hash_maintainers_and_threshold() {
    let mut svm = load_program();
    let authority = fund_signer(&mut svm);
    let authority_key = authority.pubkey();
    let too_long_id = "я".repeat(65);
    let oversized_maintainers = (0..17).map(|_| Pubkey::new_unique()).collect();
    let mut invalid_hash = repository_configuration("repo", vec![authority_key], 1);
    invalid_hash.repo_id_hash = hash(b"other").to_bytes();
    let cases = [
        (
            repository_configuration(" \t", vec![authority_key], 1),
            ProvenanceError::InvalidRepoId,
        ),
        (
            repository_configuration(&too_long_id, vec![authority_key], 1),
            ProvenanceError::InvalidRepoId,
        ),
        (invalid_hash, ProvenanceError::InvalidRepoIdHash),
        (
            repository_configuration("repo", vec![], 1),
            ProvenanceError::InvalidMaintainerCount,
        ),
        (
            repository_configuration("repo", oversized_maintainers, 1),
            ProvenanceError::InvalidMaintainerCount,
        ),
        (
            repository_configuration("repo", vec![authority_key], 0),
            ProvenanceError::InvalidThreshold,
        ),
        (
            repository_configuration("repo", vec![authority_key], 2),
            ProvenanceError::InvalidThreshold,
        ),
        (
            repository_configuration("repo", vec![Pubkey::default()], 1),
            ProvenanceError::InvalidKey,
        ),
        (
            repository_configuration("repo", vec![authority_key; 2], 1),
            ProvenanceError::DuplicateMaintainer,
        ),
    ];
    for (configuration, error) in cases {
        let (repository, result) = initialize_repository(&mut svm, &authority, configuration);
        assert_program_error(result, error);
        assert!(svm.get_account(&repository).is_none());
    }

    let longest_id = "я".repeat(64);
    let maintainers: Vec<_> = (0..16).map(|_| Pubkey::new_unique()).collect();
    let (repository, result) = initialize_repository(
        &mut svm,
        &authority,
        repository_configuration(&longest_id, maintainers, 16),
    );
    result.unwrap();
    assert_eq!(
        read_account::<Repository>(&svm, repository, REPOSITORY_BYTES).repo_id,
        longest_id
    );
}

#[test]
fn only_repository_authority_can_initialize_upgrade_guard_config() {
    let mut svm = load_program();
    let authority = fund_signer(&mut svm);
    let maintainer = fund_signer(&mut svm);
    let (repository, initialized) = initialize_repository(
        &mut svm,
        &authority,
        repository_configuration("upgrade-config", vec![maintainer.pubkey()], 1),
    );
    initialized.unwrap();
    let target = load_upgrade_target(&mut svm, repository);
    let (config, _) = UpgradeGuardConfig::derive_address(&repository, &target.program);
    let init_accounts = |authority| accounts::InitUpgradeGuardConfig {
        authority,
        repository,
        target_program: target.program,
        config,
        system_program: system_program::ID,
    };

    assert_program_error(
        send(
            &mut svm,
            &maintainer,
            init_accounts(maintainer.pubkey()),
            instruction::InitUpgradeGuardConfig {},
        ),
        ErrorCode::ConstraintHasOne as u32,
    );
    assert!(svm.get_account(&config).is_none());

    send(
        &mut svm,
        &authority,
        init_accounts(authority.pubkey()),
        instruction::InitUpgradeGuardConfig {},
    )
    .unwrap();
    let settings = read_account::<UpgradeGuardConfig>(&svm, config, UPGRADE_GUARD_CONFIG_BYTES);
    assert_eq!(settings.repository, repository);
    assert_eq!(settings.target_program, target.program);
    assert_eq!(settings.maintainers, vec![maintainer.pubkey()]);
    assert_eq!(settings.threshold, 1);
    assert_eq!(settings.version, 0);
}

#[test]
fn rejects_invalid_voting_settings_when_initializing_upgrade_guard_config() {
    let mut svm = load_program();
    let authority = fund_signer(&mut svm);
    let (repository, initialized) = initialize_repository(
        &mut svm,
        &authority,
        repository_configuration("invalid-upgrade-settings", vec![authority.pubkey()], 1),
    );
    initialized.unwrap();
    let target = load_upgrade_target(&mut svm, repository);
    let (config, _) = UpgradeGuardConfig::derive_address(&repository, &target.program);
    let mut repository_settings = read_account::<Repository>(&svm, repository, REPOSITORY_BYTES);
    let mut repository_account = svm.get_account(&repository).unwrap();

    let cases = [
        (0, 1, ProvenanceError::InvalidThreshold),
        (2, 1, ProvenanceError::InvalidThreshold),
        (1, 2, ProvenanceError::DuplicateMaintainer),
    ];
    for (threshold, key_count, error) in cases {
        repository_settings.threshold = threshold;
        repository_settings.maintainers = vec![authority.pubkey(); key_count];
        repository_settings
            .try_serialize(&mut repository_account.data.as_mut_slice())
            .unwrap();
        svm.set_account(repository, repository_account.clone())
            .unwrap();

        assert_program_error(
            send(
                &mut svm,
                &authority,
                accounts::InitUpgradeGuardConfig {
                    authority: authority.pubkey(),
                    repository,
                    target_program: target.program,
                    config,
                    system_program: system_program::ID,
                },
                instruction::InitUpgradeGuardConfig {},
            ),
            error,
        );
        assert!(svm.get_account(&config).is_none());
    }
}

#[test]
fn versions_upgrade_guard_config_when_voting_policy_changes() {
    let mut svm = load_program();
    let authority = fund_signer(&mut svm);
    let maintainer = fund_signer(&mut svm);
    let initial_maintainers = vec![maintainer.pubkey()];
    let (repository, initialized) = initialize_repository(
        &mut svm,
        &authority,
        repository_configuration("upgrade-config-version", initial_maintainers.clone(), 1),
    );
    initialized.unwrap();
    let target = load_upgrade_target(&mut svm, repository);
    let (config, _) = UpgradeGuardConfig::derive_address(&repository, &target.program);
    send(
        &mut svm,
        &authority,
        accounts::InitUpgradeGuardConfig {
            authority: authority.pubkey(),
            repository,
            target_program: target.program,
            config,
            system_program: system_program::ID,
        },
        instruction::InitUpgradeGuardConfig {},
    )
    .unwrap();

    let update_policy = |svm: &mut LiteSVM, signer: &Keypair, maintainers, threshold| {
        send(
            svm,
            signer,
            accounts::UpdateUpgradeGuardConfig {
                authority: signer.pubkey(),
                repository,
                config,
            },
            instruction::UpdateUpgradeGuardConfig {
                maintainers,
                threshold,
            },
        )
    };
    let read_settings =
        |svm: &LiteSVM| read_account::<UpgradeGuardConfig>(svm, config, UPGRADE_GUARD_CONFIG_BYTES);
    let new_maintainer = Pubkey::new_unique();
    let updated_maintainers = vec![maintainer.pubkey(), new_maintainer];
    assert_program_error(
        update_policy(&mut svm, &maintainer, updated_maintainers.clone(), 1),
        ErrorCode::ConstraintHasOne as u32,
    );
    assert_program_error(
        update_policy(&mut svm, &authority, updated_maintainers.clone(), 3),
        ProvenanceError::InvalidThreshold,
    );
    let settings = read_settings(&svm);
    assert_eq!(settings.version, 0);
    assert_eq!(settings.maintainers, initial_maintainers);
    assert_eq!(settings.threshold, 1);

    update_policy(&mut svm, &authority, updated_maintainers.clone(), 1).unwrap();
    let settings = read_settings(&svm);
    assert_eq!(settings.version, 1);
    assert_eq!(settings.maintainers, updated_maintainers);
    assert_eq!(settings.threshold, 1);

    update_policy(&mut svm, &authority, updated_maintainers.clone(), 2).unwrap();
    let settings = read_settings(&svm);
    assert_eq!(settings.version, 2);
    assert_eq!(settings.threshold, 2);

    let reordered_maintainers = vec![new_maintainer, maintainer.pubkey()];
    update_policy(&mut svm, &authority, reordered_maintainers, 2).unwrap();
    let settings = read_settings(&svm);
    assert_eq!(settings.version, 2);
    assert_eq!(settings.maintainers, updated_maintainers);
}

#[test]
fn derives_release_approval_address_and_size() {
    let config = Pubkey::new_unique();
    let release = Pubkey::new_unique();
    let config_version = 0x0102_0304_0506_0708;
    let expected_address = Pubkey::find_program_address(
        &[
            b"release-approval",
            config.as_ref(),
            release.as_ref(),
            &[8, 7, 6, 5, 4, 3, 2, 1],
        ],
        &ID,
    );

    assert_eq!(
        ReleaseApproval::derive_address(&config, &release, config_version),
        expected_address
    );
    assert_ne!(
        ReleaseApproval::derive_address(&config, &release, config_version + 1).0,
        expected_address.0
    );
    assert_eq!(
        ReleaseApproval::DISCRIMINATOR.len() + ReleaseApproval::INIT_SPACE,
        RELEASE_APPROVAL_BYTES
    );
}

#[test]
fn release_approval_matches_cli_fixture() {
    let approval = ReleaseApproval {
        release: Pubkey::new_from_array([1; 32]),
        config_version: 9_007_199_254_740_993,
        target_program: Pubkey::new_from_array([2; 32]),
        program_data: Pubkey::new_from_array([3; 32]),
        deployment_slot: 987_654_321,
        executable_hash: [4; 32],
        executable_len: 42_517,
        voters: vec![
            Pubkey::new_from_array([5; 32]),
            Pubkey::new_from_array([6; 32]),
        ],
        ready: true,
        cancelled: false,
        used: false,
    };
    let mut bytes = [0; RELEASE_APPROVAL_BYTES];
    approval.try_serialize(&mut bytes.as_mut_slice()).unwrap();
    assert_eq!(
        &bytes,
        include_bytes!("../cli/test/fixtures/release-approval.bin")
    );
}

#[test]
fn release_approval_becomes_ready_at_the_configured_threshold() {
    const MAINTAINER_COUNT: u8 = 16;
    let svm = LiteSVM::default();
    let mut config = UpgradeGuardConfig {
        repository: Pubkey::new_unique(),
        target_program: Pubkey::new_unique(),
        maintainers: (0..MAINTAINER_COUNT)
            .map(|_| Pubkey::new_unique())
            .collect(),
        threshold: 1,
        version: 1,
    };
    let mut accounts: Vec<_> = config
        .maintainers
        .iter()
        .map(|voter| {
            let address = revocation_address(&config.repository, voter);
            (address, svm.get_account(&address).unwrap_or_default())
        })
        .collect();
    let revocations: Vec<_> = accounts
        .iter_mut()
        .map(|(address, account)| AccountInfo::from((&*address, account)))
        .collect();

    for threshold in 1..=MAINTAINER_COUNT {
        config.threshold = threshold;
        let mut approval = ReleaseApproval {
            release: Pubkey::new_unique(),
            config_version: config.version,
            target_program: config.target_program,
            program_data: loader::get_program_data_address(&config.target_program),
            deployment_slot: ANCHOR_SLOT,
            executable_hash: [1; 32],
            executable_len: 1,
            voters: Vec::new(),
            ready: false,
            cancelled: false,
            used: false,
        };
        assert!(!approval.ready);
        for (index, &voter) in config.maintainers.iter().enumerate() {
            approval
                .record_vote(voter, &config, &revocations[..=index])
                .unwrap();
            let votes = index + 1;
            assert_eq!(approval.voters, config.maintainers[..votes]);
            assert_eq!(
                approval.ready,
                votes >= usize::from(threshold),
                "threshold {threshold}, votes {votes}"
            );
        }
    }
}

fn assert_duplicate_vote_rejected(
    approval: &mut ReleaseApproval,
    voter: Pubkey,
    config: &UpgradeGuardConfig,
    revocations: &[AccountInfo<'_>],
) {
    let voters = approval.voters.clone();
    let ready = approval.ready;
    let error = approval
        .record_vote(voter, config, revocations)
        .unwrap_err();
    assert_eq!(
        ProgramError::from(error),
        ProgramError::Custom(ProvenanceError::VoteAlreadyRecorded.into())
    );
    assert_eq!(approval.voters, voters);
    assert_eq!(approval.ready, ready);
}

#[test]
fn validates_release_approval_accounts() {
    let mut svm = load_program();
    let authority = fund_signer(&mut svm);
    let authority_key = authority.pubkey();
    let (repository, initialized) = initialize_repository(
        &mut svm,
        &authority,
        repository_configuration("release-repository", vec![authority_key], 1),
    );
    initialized.unwrap();
    let (other_repository, initialized) = initialize_repository(
        &mut svm,
        &authority,
        repository_configuration("other-repository", vec![authority_key], 1),
    );
    initialized.unwrap();

    let attestation = build_attestation();
    for (release_index, artifact_hash) in [(0, attestation.artifact_hash), (1, None)] {
        send(
            &mut svm,
            &authority,
            build_release_accounts(repository, authority_key, release_index),
            instruction::AnchorRelease {
                release_index,
                attestation: ReleaseAttestation {
                    artifact_hash,
                    ..attestation.clone()
                },
            },
        )
        .unwrap();
    }

    let target = load_upgrade_target(&mut svm, repository);
    let other_target = load_upgrade_target(&mut svm, repository);
    let (config, _) = UpgradeGuardConfig::derive_address(&repository, &target.program);
    send(
        &mut svm,
        &authority,
        accounts::InitUpgradeGuardConfig {
            authority: authority_key,
            repository,
            target_program: target.program,
            config,
            system_program: system_program::ID,
        },
        instruction::InitUpgradeGuardConfig {},
    )
    .unwrap();

    let guard_maintainer = fund_signer(&mut svm).pubkey();
    let revoked_maintainer = fund_signer(&mut svm).pubkey();
    let second_maintainer = Pubkey::new_unique();
    let update_guard_policy = |svm: &mut LiteSVM, threshold| {
        send(
            svm,
            &authority,
            accounts::UpdateUpgradeGuardConfig {
                authority: authority_key,
                repository,
                config,
            },
            instruction::UpdateUpgradeGuardConfig {
                maintainers: vec![guard_maintainer, revoked_maintainer, second_maintainer],
                threshold,
            },
        )
        .unwrap();
    };
    update_guard_policy(&mut svm, 2);
    revoke_key(&mut svm, repository, &authority, revoked_maintainer).unwrap();

    let mut initial_config_account = svm.get_account(&config).unwrap();
    let release = release_address(&repository, 0);
    let (approval, _) = ReleaseApproval::derive_address(&config, &release, 1);
    let (wrong_version_approval, _) = ReleaseApproval::derive_address(&config, &release, 0);
    let mut approval_account = svm.get_account(&authority_key).unwrap();
    let valid_length = target.executable_len - 1;
    let cases = [
        (
            repository,
            release,
            target.program,
            target.program_data,
            approval,
            valid_length,
            (guard_maintainer, true),
            Ok(valid_length),
        ),
        (
            other_repository,
            release,
            target.program,
            target.program_data,
            approval,
            valid_length,
            (guard_maintainer, true),
            Err(ProgramError::Custom(ErrorCode::ConstraintHasOne as u32)),
        ),
        (
            repository,
            release_address(&repository, 1),
            target.program,
            target.program_data,
            approval,
            valid_length,
            (guard_maintainer, true),
            Err(ProgramError::Custom(
                DemoUpgradeError::MissingArtifact.into(),
            )),
        ),
        (
            repository,
            release,
            other_target.program,
            other_target.program_data,
            approval,
            valid_length,
            (guard_maintainer, true),
            Err(ProgramError::Custom(ErrorCode::ConstraintHasOne as u32)),
        ),
        (
            repository,
            release,
            target.program,
            other_target.program_data,
            approval,
            valid_length,
            (guard_maintainer, true),
            Err(ProgramError::Custom(ErrorCode::ConstraintAddress as u32)),
        ),
        (
            repository,
            release,
            target.program,
            target.program_data,
            approval,
            0,
            (guard_maintainer, true),
            Err(ProgramError::Custom(
                DemoUpgradeError::InvalidExecutableLength.into(),
            )),
        ),
        (
            repository,
            release,
            target.program,
            target.program_data,
            wrong_version_approval,
            valid_length,
            (guard_maintainer, true),
            Err(ProgramError::Custom(ErrorCode::ConstraintSeeds as u32)),
        ),
        (
            repository,
            release,
            target.program,
            target.program_data,
            approval,
            valid_length,
            (guard_maintainer, false),
            Err(ProgramError::Custom(ErrorCode::AccountNotSigner as u32)),
        ),
        (
            repository,
            release,
            target.program,
            target.program_data,
            approval,
            valid_length,
            (authority_key, true),
            Err(ProgramError::Custom(ProvenanceError::NotMaintainer.into())),
        ),
        (
            repository,
            release,
            target.program,
            target.program_data,
            approval,
            valid_length,
            (revoked_maintainer, true),
            Err(ProgramError::Custom(ProvenanceError::RevokedSigner.into())),
        ),
    ];
    for (
        repository,
        release,
        target_program,
        program_data,
        approval,
        executable_len,
        (voter, signed),
        expected,
    ) in cases
    {
        let second_revocation = revocation_address(&repository, &second_maintainer);
        let mut second_revocation_account = svm.get_account(&second_revocation).unwrap_or_default();
        let mut repository_account = svm.get_account(&repository).unwrap();
        let mut release_account = svm.get_account(&release).unwrap();
        let mut target_account = svm.get_account(&target_program).unwrap();
        let mut program_data_account = svm.get_account(&program_data).unwrap();
        let mut approval_info = AccountInfo::from((&approval, &mut approval_account));
        approval_info.is_writable = true;
        let mut voter_account = svm.get_account(&voter).unwrap();
        let mut voter_info = AccountInfo::from((&voter, &mut voter_account));
        voter_info.is_signer = signed;
        let voter_revocation = revocation_address(&repository, &voter);
        let mut revocation_account = svm.get_account(&voter_revocation).unwrap_or_default();
        let account_infos = [
            voter_info,
            AccountInfo::from((&repository, &mut repository_account)),
            AccountInfo::from((&release, &mut release_account)),
            AccountInfo::from((&config, &mut initial_config_account)),
            AccountInfo::from((&voter_revocation, &mut revocation_account)),
            AccountInfo::from((&target_program, &mut target_account)),
            AccountInfo::from((&program_data, &mut program_data_account)),
            approval_info,
        ];
        let result = ApproveRelease::try_accounts(
            &ID,
            &mut account_infos.as_slice(),
            &executable_len.to_le_bytes(),
            &mut Default::default(),
            &mut Default::default(),
        );
        let length = result
            .and_then(|accounts| {
                let mut approval = accounts.approval_record(executable_len, target.authority)?;
                assert_eq!(approval.voters, [voter]);
                assert!(!approval.ready);
                assert!(!approval.cancelled);
                let revocations = [
                    accounts.voter_revocation.to_account_info(),
                    AccountInfo::from((&second_revocation, &mut second_revocation_account)),
                ];
                assert_duplicate_vote_rejected(
                    &mut approval,
                    voter,
                    &accounts.config,
                    &revocations[..1],
                );

                approval.record_vote(second_maintainer, &accounts.config, &revocations)?;
                assert_eq!(approval.voters, [voter, second_maintainer]);
                assert!(approval.ready);
                assert_duplicate_vote_rejected(
                    &mut approval,
                    voter,
                    &accounts.config,
                    &revocations,
                );
                let approval_address = *accounts.approval.key;
                let mut approval_data = svm.get_account(&authority_key).unwrap();
                approval_data.owner = ID;
                approval_data.data.resize(RELEASE_APPROVAL_BYTES, 0);
                approval.try_serialize(&mut approval_data.data.as_mut_slice())?;
                svm.set_account(approval_address, approval_data.clone())
                    .unwrap();
                let stored_approval =
                    read_account::<ReleaseApproval>(&svm, approval_address, RELEASE_APPROVAL_BYTES);
                assert_eq!(stored_approval.config_version, accounts.config.version);
                assert!(stored_approval.ready);

                let check_execution =
                    |svm: &LiteSVM,
                     release,
                     target_program,
                     program_data,
                     prepare: fn(&mut AccountInfo, &mut AccountInfo)| {
                        let mut release_account = svm.get_account(&release).unwrap();
                        let mut target_account = svm.get_account(&target_program).unwrap();
                        let mut deployment = svm.get_account(&program_data).unwrap();
                        let mut program_info =
                            AccountInfo::from((&target_program, &mut target_account));
                        let mut deployment_info =
                            AccountInfo::from((&program_data, &mut deployment));
                        prepare(&mut program_info, &mut deployment_info);
                        let mut approval_account = svm.get_account(&approval_address).unwrap();
                        let mut approval_info =
                            AccountInfo::from((&approval_address, &mut approval_account));
                        approval_info.is_writable = true;
                        let execution_accounts = [
                            AccountInfo::from((&release, &mut release_account)),
                            program_info,
                            deployment_info,
                            approval_info,
                        ];
                        ExecuteReleaseUpgrade::try_accounts(
                            &ID,
                            &mut execution_accounts.as_slice(),
                            &[],
                            &mut Default::default(),
                            &mut Default::default(),
                        )
                        .and_then(|accounts| accounts.program_data_address())
                        .map_err(ProgramError::from)
                    };
                let validate_execution = |svm: &LiteSVM, release, target_program| {
                    let address = loader::get_program_data_address(&target_program);
                    check_execution(svm, release, target_program, address, |_, _| {})
                };
                assert_eq!(
                    validate_execution(&svm, release, target_program),
                    Ok(program_data)
                );
                assert_eq!(
                    check_execution(
                        &svm,
                        release,
                        target_program,
                        other_target.program_data,
                        |_, _| {}
                    ),
                    Err(ProgramError::Custom(
                        DemoUpgradeError::MismatchedProgramData.into()
                    ))
                );
                assert_eq!(
                    check_execution(&svm, release, target_program, program_data, |program, _| {
                        let state = UpgradeableLoaderState::Program {
                            programdata_address: Pubkey::new_unique(),
                        };
                        program
                            .data
                            .borrow_mut()
                            .copy_from_slice(&bincode::serialize(&state).unwrap());
                    }),
                    Err(ProgramError::Custom(
                        DemoUpgradeError::MismatchedProgramData.into()
                    ))
                );
                assert_eq!(
                    check_execution(
                        &svm,
                        release,
                        target_program,
                        program_data,
                        |_, deployment| {
                            deployment.owner = &system_program::ID;
                        }
                    ),
                    Err(ProgramError::Custom(
                        ErrorCode::AccountOwnedByWrongProgram as u32
                    ))
                );
                assert_eq!(
                    check_execution(
                        &svm,
                        release,
                        target_program,
                        program_data,
                        |_, deployment| advance_deployment_slot(&mut deployment.data.borrow_mut())
                    ),
                    Err(ProgramError::Custom(DemoUpgradeError::StaleApproval.into()))
                );
                assert_eq!(
                    validate_execution(&svm, release_address(&repository, 1), target_program),
                    Err(ProgramError::Custom(ErrorCode::ConstraintHasOne as u32))
                );
                assert_eq!(
                    validate_execution(&svm, release, other_target.program),
                    Err(ProgramError::Custom(ErrorCode::ConstraintHasOne as u32))
                );

                update_guard_policy(&mut svm, 1);
                let updated_policy =
                    read_account::<UpgradeGuardConfig>(&svm, config, UPGRADE_GUARD_CONFIG_BYTES);
                assert_eq!(updated_policy.threshold, 1);
                assert_eq!(updated_policy.version, stored_approval.config_version + 1);

                let mut current_accounts: Vec<_> = account_infos
                    .iter()
                    .map(|info| (info, svm.get_account(info.key).unwrap_or_default()))
                    .collect();
                let current_infos: Vec<_> = current_accounts
                    .iter_mut()
                    .map(|(original, account)| {
                        let mut info = AccountInfo::from((original.key, account));
                        info.is_signer = original.is_signer;
                        info.is_writable = original.is_writable;
                        info
                    })
                    .collect();
                let stale_approval = ApproveRelease::try_accounts(
                    &ID,
                    &mut current_infos.as_slice(),
                    &executable_len.to_le_bytes(),
                    &mut Default::default(),
                    &mut Default::default(),
                )
                .map(|_| ())
                .map_err(ProgramError::from);
                assert_eq!(
                    stale_approval,
                    Err(ProgramError::Custom(ErrorCode::ConstraintSeeds as u32))
                );

                let votes = &approval.voters;
                assert_eq!(accounts.config.valid_vote_count(votes, &revocations)?, 2);

                revoke_key(&mut svm, repository, &authority, second_maintainer).unwrap();
                let mut voter_revocation_account =
                    svm.get_account(&voter_revocation).unwrap_or_default();
                let mut revoked_vote_account = svm.get_account(&second_revocation).unwrap();
                let revocations = [
                    AccountInfo::from((&voter_revocation, &mut voter_revocation_account)),
                    AccountInfo::from((&second_revocation, &mut revoked_vote_account)),
                ];
                assert_eq!(accounts.config.valid_vote_count(votes, &revocations)?, 1);

                let cancellation_cases = [
                    (authority_key, true, Ok(())),
                    (
                        voter,
                        true,
                        Err(ProgramError::Custom(ErrorCode::ConstraintHasOne as u32)),
                    ),
                    (
                        authority_key,
                        false,
                        Err(ProgramError::Custom(ErrorCode::AccountNotSigner as u32)),
                    ),
                ];
                for (initiator, signed, expected) in cancellation_cases {
                    let mut repository_account = svm.get_account(&repository).unwrap();
                    let mut config_account = svm.get_account(&config).unwrap();
                    let mut initiator_account = svm.get_account(&initiator).unwrap();
                    let mut initiator_info =
                        AccountInfo::from((&initiator, &mut initiator_account));
                    initiator_info.is_signer = signed;
                    let mut approval_info =
                        AccountInfo::from((&approval_address, &mut approval_data));
                    approval_info.is_writable = true;
                    let accounts = [
                        initiator_info,
                        AccountInfo::from((&repository, &mut repository_account)),
                        AccountInfo::from((&config, &mut config_account)),
                        approval_info,
                    ];
                    let result = CancelReleaseApproval::try_accounts(
                        &ID,
                        &mut accounts.as_slice(),
                        &[],
                        &mut Default::default(),
                        &mut Default::default(),
                    )
                    .map(|_| ())
                    .map_err(ProgramError::from);
                    assert_eq!(result, expected);
                }

                assert!(!approval.used);
                for used in [true, false] {
                    approval.used = used;
                    approval.try_serialize(&mut approval_data.data.as_mut_slice())?;
                    svm.set_account(approval_address, approval_data.clone())
                        .unwrap();
                    let result = send(
                        &mut svm,
                        &authority,
                        accounts::CancelReleaseApproval {
                            authority: authority_key,
                            repository,
                            config,
                            approval: approval_address,
                        },
                        instruction::CancelReleaseApproval {},
                    );
                    if used {
                        assert_program_error(result, ProvenanceError::ReleaseApprovalUsed);
                    } else {
                        result.unwrap();
                    }
                    let stored = read_account::<ReleaseApproval>(
                        &svm,
                        approval_address,
                        RELEASE_APPROVAL_BYTES,
                    );
                    assert_eq!(stored.used, used);
                    assert_eq!(stored.cancelled, !used);
                }

                assert_eq!(
                    validate_execution(&svm, release, target_program),
                    Err(ProgramError::Custom(
                        ProvenanceError::ReleaseApprovalCancelled.into()
                    ))
                );
                Ok(approval.executable_len)
            })
            .map_err(ProgramError::from);
        assert_eq!(length, expected);
    }

    let policy = read_account::<UpgradeGuardConfig>(&svm, config, UPGRADE_GUARD_CONFIG_BYTES);
    let voters = [guard_maintainer, revoked_maintainer, authority_key];
    let clear_address = revocation_address(&repository, &guard_maintainer);
    let revoked_address = revocation_address(&repository, &revoked_maintainer);
    let unlisted_address = revocation_address(&repository, &authority_key);
    let mut clear_account = svm.get_account(&clear_address).unwrap_or_default();
    let mut revoked_account = svm.get_account(&revoked_address).unwrap();
    let mut unlisted_account = svm.get_account(&unlisted_address).unwrap_or_default();
    let mut revocations = [
        AccountInfo::from((&clear_address, &mut clear_account)),
        AccountInfo::from((&revoked_address, &mut revoked_account)),
        AccountInfo::from((&unlisted_address, &mut unlisted_account)),
    ];
    assert_eq!(
        Revocation::unrevoked_voters(&repository, &voters, &revocations).unwrap(),
        [guard_maintainer, authority_key]
    );
    assert_eq!(policy.valid_vote_count(&voters, &revocations).unwrap(), 1);

    let missing = policy.valid_vote_count(&voters, &revocations[..2]);
    revocations.swap(0, 1);
    let wrong_order = policy.valid_vote_count(&voters, &revocations);
    for result in [missing, wrong_order] {
        assert_eq!(
            ProgramError::from(result.unwrap_err()),
            ProgramError::Custom(ProvenanceError::InvalidVoteRevocations.into())
        );
    }
}

#[test]
fn rejects_wrong_signers_addresses_indices_and_invalid_attestations() {
    let mut svm = load_program();
    let authority = fund_signer(&mut svm);
    let publisher = fund_signer(&mut svm);
    let (repository, result) = initialize_repository(
        &mut svm,
        &authority,
        repository_configuration("repo", vec![publisher.pubkey()], 1),
    );
    result.unwrap();

    let anchor = |release_index| instruction::AnchorRelease {
        release_index,
        attestation: build_attestation(),
    };
    let authority_accounts = build_release_accounts(repository, authority.pubkey(), 0);
    assert_program_error(
        send(&mut svm, &authority, authority_accounts, anchor(0)),
        ProvenanceError::NotMaintainer,
    );
    assert_program_error(
        send(
            &mut svm,
            &publisher,
            build_release_accounts(repository, publisher.pubkey(), 2),
            anchor(2),
        ),
        ProvenanceError::InvalidReleaseIndex,
    );

    let mut wrong_revocation = build_release_accounts(repository, publisher.pubkey(), 0);
    wrong_revocation.signer_revocation = revocation_address(&repository, &authority.pubkey());
    assert_program_error(
        send(&mut svm, &publisher, wrong_revocation, anchor(0)),
        ErrorCode::ConstraintSeeds as u32,
    );
    assert_program_error(
        send(
            &mut svm,
            &publisher,
            build_release_accounts(repository, publisher.pubkey(), 1),
            anchor(0),
        ),
        ErrorCode::ConstraintSeeds as u32,
    );

    let invalid_attestations = [
        (
            ReleaseAttestation {
                commit_count: 0,
                ..build_attestation()
            },
            ProvenanceError::EmptyRelease,
        ),
        (
            ReleaseAttestation {
                merkle_root: [0; 32],
                ..build_attestation()
            },
            ProvenanceError::EmptyMerkleRoot,
        ),
        (
            ReleaseAttestation {
                ai_bps: 10_001,
                ..build_attestation()
            },
            ProvenanceError::InvalidAiBps,
        ),
    ];
    for (attestation, error) in invalid_attestations {
        let release_accounts = build_release_accounts(repository, publisher.pubkey(), 0);
        let release_address = release_accounts.release;
        assert_program_error(
            send(
                &mut svm,
                &publisher,
                release_accounts,
                instruction::AnchorRelease {
                    release_index: 0,
                    attestation,
                },
            ),
            error,
        );
        assert!(svm.get_account(&release_address).is_none());
        assert_eq!(
            read_account::<Repository>(&svm, repository, REPOSITORY_BYTES).release_count,
            0
        );
    }

    send(
        &mut svm,
        &publisher,
        build_release_accounts(repository, publisher.pubkey(), 0),
        anchor(0),
    )
    .unwrap();
    assert!(send(
        &mut svm,
        &publisher,
        build_release_accounts(repository, publisher.pubkey(), 0),
        anchor(0),
    )
    .is_err());
    assert_eq!(
        read_account::<Repository>(&svm, repository, REPOSITORY_BYTES).release_count,
        1
    );
}

#[test]
fn revocation_is_authority_only_repository_scoped_and_preserves_prior_anchors() {
    let mut svm = load_program();
    let authority = fund_signer(&mut svm);
    let publisher = fund_signer(&mut svm);
    let publisher_key = publisher.pubkey();
    let (repository, result) = initialize_repository(
        &mut svm,
        &authority,
        repository_configuration("repo", vec![publisher_key], 1),
    );
    result.unwrap();
    let (other_repo, result) = initialize_repository(
        &mut svm,
        &authority,
        repository_configuration("other", vec![publisher_key], 1),
    );
    result.unwrap();

    let revocation_address = revocation_address(&repository, &publisher_key);
    let pre_funding = svm.get_sysvar::<Rent>().minimum_balance(0);
    svm.airdrop(&revocation_address, pre_funding).unwrap();
    let anchor = |release_index| instruction::AnchorRelease {
        release_index,
        attestation: build_attestation(),
    };
    set_clock(&mut svm, ANCHOR_SLOT, ANCHOR_TIMESTAMP);
    send(
        &mut svm,
        &publisher,
        build_release_accounts(repository, publisher_key, 0),
        anchor(0),
    )
    .unwrap();
    assert_program_error(
        revoke_key(&mut svm, repository, &publisher, publisher_key),
        ProvenanceError::NotAuthority,
    );

    set_clock(&mut svm, REVOCATION_SLOT, ANCHOR_TIMESTAMP);
    revoke_key(&mut svm, repository, &authority, publisher_key).unwrap();
    let revocation = read_account::<Revocation>(&svm, revocation_address, REVOCATION_BYTES);
    assert_eq!(revocation.repository, repository);
    assert_eq!(revocation.revoked_key, publisher_key);
    assert_eq!(revocation.slot, REVOCATION_SLOT);
    assert_program_error(
        send(
            &mut svm,
            &publisher,
            build_release_accounts(repository, publisher_key, 1),
            anchor(1),
        ),
        ProvenanceError::RevokedSigner,
    );
    send(
        &mut svm,
        &publisher,
        build_release_accounts(other_repo, publisher_key, 0),
        anchor(0),
    )
    .unwrap();

    set_clock(&mut svm, REVOCATION_SLOT + 1, ANCHOR_TIMESTAMP);
    assert!(revoke_key(&mut svm, repository, &authority, publisher_key).is_err());
    assert_eq!(
        read_account::<Revocation>(&svm, revocation_address, REVOCATION_BYTES).slot,
        REVOCATION_SLOT
    );
    assert_eq!(
        read_account::<Release>(&svm, release_address(&repository, 0), RELEASE_BYTES).slot,
        ANCHOR_SLOT
    );
    assert_eq!(
        read_account::<Repository>(&svm, repository, REPOSITORY_BYTES).release_count,
        1
    );
}

#[test]
fn demo_upgrade_checks_approval_accounts_and_buffer_before_execution() {
    let mut svm = load_program();
    let authority = fund_signer(&mut svm);
    let outsider = fund_signer(&mut svm);
    let (repository, initialized) = initialize_repository(
        &mut svm,
        &authority,
        repository_configuration("upgrade-demo", vec![authority.pubkey()], 1),
    );
    initialized.unwrap();
    let release_accounts = build_release_accounts(repository, authority.pubkey(), 0);
    let release = release_accounts.release;
    send(
        &mut svm,
        &authority,
        release_accounts,
        instruction::AnchorRelease {
            release_index: 0,
            attestation: build_attestation(),
        },
    )
    .unwrap();
    let target = load_upgrade_target(&mut svm, repository);
    let approve_accounts = |authority, repository, release: Pubkey| accounts::ApproveDemoUpgrade {
        authority,
        repository,
        release,
        target_program: target.program,
        program_data: target.program_data,
        upgrade_authority: target.authority,
        approval: Pubkey::find_program_address(
            &[b"demo-approval", release.as_ref(), target.program.as_ref()],
            &ID,
        )
        .0,
        system_program: system_program::ID,
    };
    let approve = || instruction::ApproveDemoUpgrade {
        executable_len: target.executable_len,
    };
    assert_program_error(
        send(
            &mut svm,
            &outsider,
            approve_accounts(outsider.pubkey(), repository, release),
            approve(),
        ),
        ProvenanceError::NotAuthority,
    );

    let noncanonical_repository = Pubkey::new_unique();
    let noncanonical_release = Pubkey::new_unique();
    svm.set_account(
        noncanonical_repository,
        svm.get_account(&repository).unwrap(),
    )
    .unwrap();
    svm.set_account(noncanonical_release, svm.get_account(&release).unwrap())
        .unwrap();
    for (supplied_repository, supplied_release) in [
        (noncanonical_repository, release),
        (repository, noncanonical_release),
    ] {
        assert_program_error(
            send(
                &mut svm,
                &authority,
                approve_accounts(authority.pubkey(), supplied_repository, supplied_release),
                approve(),
            ),
            ErrorCode::ConstraintSeeds as u32,
        );
    }
    let valid_accounts = approve_accounts(authority.pubkey(), repository, release);
    let approval = valid_accounts.approval;
    for executable_len in [0, target.executable_len + 1] {
        assert_program_error(
            send(
                &mut svm,
                &authority,
                approve_accounts(authority.pubkey(), repository, release),
                instruction::ApproveDemoUpgrade { executable_len },
            ),
            DemoUpgradeError::InvalidExecutableLength,
        );
        assert!(svm.get_account(&approval).is_none());
    }
    send(&mut svm, &authority, valid_accounts, approve()).unwrap();

    let foreign_buffer = Pubkey::new_unique();
    let mut loader_buffer = svm.get_account(&outsider.pubkey()).unwrap();
    loader_buffer.owner = loader::ID;
    loader_buffer.data = bincode::serialize(&UpgradeableLoaderState::Buffer {
        authority_address: Some(outsider.pubkey()),
    })
    .unwrap();
    svm.set_account(foreign_buffer, loader_buffer).unwrap();

    for buffer in [outsider.pubkey(), foreign_buffer] {
        assert_program_error(
            send(
                &mut svm,
                &outsider,
                accounts::ExecuteDemoUpgrade {
                    repository,
                    release,
                    target_program: target.program,
                    program_data: target.program_data,
                    buffer,
                    upgrade_authority: target.authority,
                    spill: authority.pubkey(),
                    approval,
                    rent: sysvar::rent::ID,
                    clock: sysvar::clock::ID,
                    loader_program: loader::ID,
                },
                instruction::ExecuteDemoUpgrade {},
            ),
            DemoUpgradeError::InvalidBuffer,
        );
    }
    let approval_account = svm.get_account(&approval).unwrap();
    let approval_record =
        DemoUpgradeApproval::try_deserialize(&mut approval_account.data.as_slice()).unwrap();
    assert!(!approval_record.used);
}
