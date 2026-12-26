use anchor_lang::prelude::*;
use anchor_lang::solana_program::bpf_loader_upgradeable as loader;
use anchor_lang::system_program;
use solana_sha256_hasher::hash;

mod upgrade_demo;
pub use upgrade_demo::*;

#[cfg(not(feature = "devnet-demo"))]
declare_id!("7o9e6sPey2A9UwwYkQkPkBvyk7QEnUhwPb7LfetEJad2");
#[cfg(feature = "devnet-demo")]
declare_id!("AYT1mqEuzX9Rf3Rm2SaLFTYuXzT1bEXqw8NhrDPXkmbj");

const MAX_REPO_ID_BYTES: usize = 128;
const MAX_MAINTAINERS: usize = 16;
const MAX_AI_BPS: u16 = 10_000;
const REPOSITORY_SEED: &[u8] = b"repo";
const RELEASE_SEED: &[u8] = b"release";
const REVOCATION_SEED: &[u8] = b"revocation";
const UPGRADE_GUARD_CONFIG_SEED: &[u8] = b"upgrade-guard-config";
const RELEASE_APPROVAL_SEED: &[u8] = b"release-approval";

#[program]
pub mod sol_provenance {
    use super::*;

    pub fn init_repo(
        ctx: Context<InitRepo>,
        repo_id_hash: [u8; 32],
        repo_id: String,
        maintainers: Vec<Pubkey>,
        threshold: u8,
    ) -> Result<()> {
        validate_repo_id(&repo_id, repo_id_hash)?;
        validate_maintainers(&maintainers, threshold)?;

        ctx.accounts.repository.set_inner(Repository {
            authority: ctx.accounts.authority.key(),
            repo_id,
            repo_id_hash,
            maintainers,
            threshold,
            release_count: 0,
            bump: ctx.bumps.repository,
        });
        Ok(())
    }

    pub fn init_upgrade_guard_config(ctx: Context<InitUpgradeGuardConfig>) -> Result<()> {
        ctx.accounts.initialize()
    }

    pub fn update_upgrade_guard_config(
        ctx: Context<UpdateUpgradeGuardConfig>,
        maintainers: Vec<Pubkey>,
        threshold: u8,
    ) -> Result<()> {
        ctx.accounts
            .config
            .update_voting_policy(maintainers, threshold)
    }

    pub fn anchor_release(
        ctx: Context<AnchorRelease>,
        release_index: u64,
        attestation: ReleaseAttestation,
    ) -> Result<()> {
        attestation.validate()?;
        let repository = &mut ctx.accounts.repository;
        let next_release_count = repository
            .release_count
            .checked_add(1)
            .ok_or(ProvenanceError::ReleaseCountOverflow)?;
        let clock = Clock::get()?;

        ctx.accounts.release.set_inner(Release {
            repository: repository.key(),
            release_index,
            attestation,
            signer: ctx.accounts.signer.key(),
            slot: clock.slot,
            timestamp: clock.unix_timestamp,
        });
        repository.release_count = next_release_count;
        Ok(())
    }

    pub fn revoke_key(ctx: Context<RevokeKey>, revoked_key: Pubkey) -> Result<()> {
        require_keys_neq!(revoked_key, Pubkey::default(), ProvenanceError::InvalidKey);
        ctx.accounts.revocation.set_inner(Revocation {
            repository: ctx.accounts.repository.key(),
            revoked_key,
            slot: Clock::get()?.slot,
        });
        Ok(())
    }

    pub fn cancel_release_approval(ctx: Context<CancelReleaseApproval>) -> Result<()> {
        ctx.accounts.approval.cancelled = true;
        Ok(())
    }

    pub fn approve_demo_upgrade(
        ctx: Context<ApproveDemoUpgrade>,
        executable_len: u32,
    ) -> Result<()> {
        ctx.accounts.approve(executable_len)
    }

    pub fn execute_demo_upgrade(ctx: Context<ExecuteDemoUpgrade>) -> Result<()> {
        ctx.accounts.execute(ctx.bumps.upgrade_authority)
    }
}

fn validate_repo_id(repo_id: &str, repo_id_hash: [u8; 32]) -> Result<()> {
    require!(
        !repo_id.trim().is_empty() && repo_id.len() <= MAX_REPO_ID_BYTES,
        ProvenanceError::InvalidRepoId
    );
    require!(
        hash(repo_id.as_bytes()).to_bytes() == repo_id_hash,
        ProvenanceError::InvalidRepoIdHash
    );
    Ok(())
}

fn validate_maintainers(maintainers: &[Pubkey], threshold: u8) -> Result<()> {
    require!(
        !maintainers.is_empty() && maintainers.len() <= MAX_MAINTAINERS,
        ProvenanceError::InvalidMaintainerCount
    );
    validate_threshold(threshold, maintainers.len())?;
    for (index, maintainer) in maintainers.iter().enumerate() {
        require_keys_neq!(*maintainer, Pubkey::default(), ProvenanceError::InvalidKey);
        require!(
            !maintainers[..index].contains(maintainer),
            ProvenanceError::DuplicateMaintainer
        );
    }
    Ok(())
}

fn validate_threshold(threshold: u8, maintainer_count: usize) -> Result<()> {
    require!(
        threshold > 0 && usize::from(threshold) <= maintainer_count,
        ProvenanceError::InvalidThreshold
    );
    Ok(())
}

#[derive(Accounts)]
#[instruction(repo_id_hash: [u8; 32])]
pub struct InitRepo<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = Repository::DISCRIMINATOR.len() + Repository::INIT_SPACE,
        seeds = [REPOSITORY_SEED, authority.key().as_ref(), repo_id_hash.as_ref()],
        bump,
    )]
    pub repository: Account<'info, Repository>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct InitUpgradeGuardConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        seeds = [REPOSITORY_SEED, repository.authority.as_ref(), repository.repo_id_hash.as_ref()],
        bump = repository.bump,
        has_one = authority,
    )]
    pub repository: Account<'info, Repository>,
    /// CHECK: The target is an executable owned by the upgradeable loader.
    #[account(executable, owner = loader::ID)]
    pub target_program: UncheckedAccount<'info>,
    #[account(
        init,
        payer = authority,
        space = UpgradeGuardConfig::DISCRIMINATOR.len() + UpgradeGuardConfig::INIT_SPACE,
        seeds = [UPGRADE_GUARD_CONFIG_SEED, repository.key().as_ref(), target_program.key().as_ref()],
        bump,
    )]
    pub config: Account<'info, UpgradeGuardConfig>,
    pub system_program: Program<'info, System>,
}

impl InitUpgradeGuardConfig<'_> {
    pub fn initialize(&mut self) -> Result<()> {
        let threshold = self.repository.threshold;
        validate_maintainers(&self.repository.maintainers, threshold)?;
        self.config.set_inner(UpgradeGuardConfig {
            repository: self.repository.key(),
            target_program: self.target_program.key(),
            maintainers: self.repository.maintainers.clone(),
            threshold,
            version: 0,
        });
        Ok(())
    }
}

#[derive(Accounts)]
pub struct UpdateUpgradeGuardConfig<'info> {
    pub authority: Signer<'info>,
    #[account(
        seeds = [REPOSITORY_SEED, repository.authority.as_ref(), repository.repo_id_hash.as_ref()],
        bump = repository.bump,
        has_one = authority,
    )]
    pub repository: Account<'info, Repository>,
    #[account(
        mut,
        seeds = [UPGRADE_GUARD_CONFIG_SEED, repository.key().as_ref(), config.target_program.as_ref()],
        bump,
        has_one = repository,
    )]
    pub config: Account<'info, UpgradeGuardConfig>,
}

#[derive(Accounts)]
#[instruction(release_index: u64)]
pub struct AnchorRelease<'info> {
    #[account(mut)]
    pub signer: Signer<'info>,
    #[account(
        mut,
        seeds = [REPOSITORY_SEED, repository.authority.as_ref(), repository.repo_id_hash.as_ref()],
        bump = repository.bump,
        constraint = repository.maintainers.contains(&signer.key()) @ ProvenanceError::NotMaintainer,
        constraint = repository.release_count == release_index @ ProvenanceError::InvalidReleaseIndex,
    )]
    pub repository: Account<'info, Repository>,
    /// CHECK: The canonical PDA is system-owned and empty until this program records a revocation.
    #[account(
        seeds = [REVOCATION_SEED, repository.key().as_ref(), signer.key().as_ref()],
        bump,
        constraint = Revocation::is_clear(&signer_revocation) @ ProvenanceError::RevokedSigner,
    )]
    pub signer_revocation: UncheckedAccount<'info>,
    #[account(
        init,
        payer = signer,
        space = Release::DISCRIMINATOR.len() + Release::INIT_SPACE,
        seeds = [RELEASE_SEED, repository.key().as_ref(), release_index.to_le_bytes().as_ref()],
        bump,
    )]
    pub release: Account<'info, Release>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(executable_len: u32)]
pub struct ApproveRelease<'info> {
    pub voter: Signer<'info>,
    #[account(
        seeds = [REPOSITORY_SEED, repository.authority.as_ref(), repository.repo_id_hash.as_ref()],
        bump = repository.bump,
    )]
    pub repository: Account<'info, Repository>,
    #[account(
        seeds = [RELEASE_SEED, release.repository.as_ref(), release.release_index.to_le_bytes().as_ref()],
        bump,
        has_one = repository,
        constraint = release.attestation.artifact_hash.is_some() @ DemoUpgradeError::MissingArtifact,
    )]
    pub release: Account<'info, Release>,
    #[account(
        seeds = [UPGRADE_GUARD_CONFIG_SEED, repository.key().as_ref(), config.target_program.as_ref()],
        bump,
        has_one = repository,
        has_one = target_program,
        constraint = config.maintainers.contains(&voter.key()) @ ProvenanceError::NotMaintainer,
    )]
    pub config: Account<'info, UpgradeGuardConfig>,
    /// CHECK: This PDA stays system-owned and empty until the voter is revoked.
    #[account(
        seeds = [REVOCATION_SEED, repository.key().as_ref(), voter.key().as_ref()],
        bump,
        constraint = Revocation::is_clear(&voter_revocation) @ ProvenanceError::RevokedSigner,
    )]
    pub voter_revocation: UncheckedAccount<'info>,
    /// CHECK: The executable is bound to the guard configuration.
    #[account(executable, owner = loader::ID)]
    pub target_program: UncheckedAccount<'info>,
    /// CHECK: The address is derived for this executable under loader-v3.
    #[account(
        address = loader::get_program_data_address(&target_program.key()),
        owner = loader::ID,
        constraint = executable_len > 0 @ DemoUpgradeError::InvalidExecutableLength,
    )]
    pub program_data: UncheckedAccount<'info>,
    /// CHECK: Seeds bind this account to the release and current guard configuration.
    #[account(
        mut,
        seeds = [
            RELEASE_APPROVAL_SEED,
            config.key().as_ref(),
            release.key().as_ref(),
            &config.version.to_le_bytes(),
        ],
        bump,
    )]
    pub approval: UncheckedAccount<'info>,
}

impl ApproveRelease<'_> {
    pub fn approval_record(
        &self,
        executable_len: u32,
        expected_upgrade_authority: Pubkey,
    ) -> Result<ReleaseApproval> {
        let deployment_slot = upgrade_demo::deployment_slot(
            &self.target_program,
            &self.program_data,
            expected_upgrade_authority,
        )?;
        let mut approval = ReleaseApproval {
            release: self.release.key(),
            config_version: self.config.version,
            target_program: self.target_program.key(),
            program_data: self.program_data.key(),
            deployment_slot,
            executable_hash: upgrade_demo::approved_hash(&self.release)?,
            executable_len,
            voters: Vec::new(),
            ready: false,
            cancelled: false,
            used: false,
        };
        approval.record_vote(
            self.voter.key(),
            &self.config,
            &[self.voter_revocation.to_account_info()],
        )?;
        Ok(approval)
    }
}

#[derive(Accounts)]
pub struct CancelReleaseApproval<'info> {
    pub authority: Signer<'info>,
    #[account(
        seeds = [REPOSITORY_SEED, repository.authority.as_ref(), repository.repo_id_hash.as_ref()],
        bump = repository.bump,
        has_one = authority,
    )]
    pub repository: Account<'info, Repository>,
    #[account(
        seeds = [UPGRADE_GUARD_CONFIG_SEED, repository.key().as_ref(), config.target_program.as_ref()],
        bump,
        has_one = repository,
    )]
    pub config: Account<'info, UpgradeGuardConfig>,
    #[account(
        mut,
        seeds = [
            RELEASE_APPROVAL_SEED,
            config.key().as_ref(),
            approval.release.as_ref(),
            &approval.config_version.to_le_bytes(),
        ],
        bump,
        constraint = !approval.used @ ProvenanceError::ReleaseApprovalUsed,
    )]
    pub approval: Account<'info, ReleaseApproval>,
}

#[derive(Accounts)]
pub struct ExecuteReleaseUpgrade<'info> {
    pub release: Account<'info, Release>,
    /// CHECK: The address must match the program recorded in the approval.
    #[account(executable, owner = loader::ID)]
    pub target_program: UncheckedAccount<'info>,
    #[account(
        address = loader::get_program_data_address(&target_program.key()),
        constraint = upgrade_demo::program_data_address(&target_program)? == program_data.key()
            @ DemoUpgradeError::MismatchedProgramData,
    )]
    pub program_data: Account<'info, ProgramData>,
    #[account(
        mut,
        has_one = release,
        has_one = target_program,
        has_one = program_data,
        constraint = !approval.cancelled @ ProvenanceError::ReleaseApprovalCancelled,
        constraint = program_data.slot == approval.deployment_slot @ DemoUpgradeError::StaleApproval,
    )]
    pub approval: Account<'info, ReleaseApproval>,
}

impl ExecuteReleaseUpgrade<'_> {
    pub fn program_data_address(&self) -> Result<Pubkey> {
        upgrade_demo::program_data_address(&self.target_program)
    }
}

#[derive(Accounts)]
#[instruction(revoked_key: Pubkey)]
pub struct RevokeKey<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        seeds = [REPOSITORY_SEED, repository.authority.as_ref(), repository.repo_id_hash.as_ref()],
        bump = repository.bump,
        has_one = authority @ ProvenanceError::NotAuthority,
    )]
    pub repository: Account<'info, Repository>,
    #[account(
        init,
        payer = authority,
        space = Revocation::DISCRIMINATOR.len() + Revocation::INIT_SPACE,
        seeds = [REVOCATION_SEED, repository.key().as_ref(), revoked_key.as_ref()],
        bump,
    )]
    pub revocation: Account<'info, Revocation>,
    pub system_program: Program<'info, System>,
}

#[account]
#[derive(InitSpace)]
pub struct Repository {
    pub authority: Pubkey,
    #[max_len(MAX_REPO_ID_BYTES)]
    pub repo_id: String,
    pub repo_id_hash: [u8; 32],
    #[max_len(MAX_MAINTAINERS)]
    pub maintainers: Vec<Pubkey>,
    pub threshold: u8,
    pub release_count: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct UpgradeGuardConfig {
    pub repository: Pubkey,
    pub target_program: Pubkey,
    #[max_len(MAX_MAINTAINERS)]
    pub maintainers: Vec<Pubkey>,
    pub threshold: u8,
    pub version: u64,
}

impl UpgradeGuardConfig {
    pub fn valid_vote_count(
        &self,
        voters: &[Pubkey],
        revocations: &[AccountInfo<'_>],
    ) -> Result<usize> {
        let unrevoked = Revocation::unrevoked_voters(&self.repository, voters, revocations)?;
        Ok(unrevoked
            .iter()
            .filter(|voter| self.maintainers.contains(voter))
            .count())
    }

    fn update_voting_policy(&mut self, maintainers: Vec<Pubkey>, threshold: u8) -> Result<()> {
        validate_maintainers(&maintainers, threshold)?;
        let same_maintainers = maintainers.len() == self.maintainers.len()
            && maintainers.iter().all(|key| self.maintainers.contains(key));
        if same_maintainers && threshold == self.threshold {
            return Ok(());
        }

        self.version = self
            .version
            .checked_add(1)
            .ok_or(ProvenanceError::UpgradeGuardConfigVersionOverflow)?;
        self.maintainers = maintainers;
        self.threshold = threshold;
        Ok(())
    }

    pub fn derive_address(repository: &Pubkey, target_program: &Pubkey) -> (Pubkey, u8) {
        Pubkey::find_program_address(
            &[
                UPGRADE_GUARD_CONFIG_SEED,
                repository.as_ref(),
                target_program.as_ref(),
            ],
            &ID,
        )
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, InitSpace)]
pub struct ReleaseAttestation {
    pub merkle_root: [u8; 32],
    pub commit_count: u32,
    pub ai_bps: u16,
    pub artifact_hash: Option<[u8; 32]>,
}

impl ReleaseAttestation {
    fn validate(&self) -> Result<()> {
        require!(self.commit_count > 0, ProvenanceError::EmptyRelease);
        require!(
            self.merkle_root != [0; 32],
            ProvenanceError::EmptyMerkleRoot
        );
        require!(self.ai_bps <= MAX_AI_BPS, ProvenanceError::InvalidAiBps);
        Ok(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct Release {
    pub repository: Pubkey,
    pub release_index: u64,
    pub attestation: ReleaseAttestation,
    pub signer: Pubkey,
    pub slot: u64,
    pub timestamp: i64,
}

#[account]
#[derive(InitSpace)]
pub struct ReleaseApproval {
    pub release: Pubkey,
    pub config_version: u64,
    pub target_program: Pubkey,
    pub program_data: Pubkey,
    pub deployment_slot: u64,
    pub executable_hash: [u8; 32],
    pub executable_len: u32,
    #[max_len(MAX_MAINTAINERS)]
    pub voters: Vec<Pubkey>,
    pub ready: bool,
    pub cancelled: bool,
    pub used: bool,
}

impl ReleaseApproval {
    pub fn record_vote(
        &mut self,
        voter: Pubkey,
        config: &UpgradeGuardConfig,
        revocations: &[AccountInfo<'_>],
    ) -> Result<()> {
        require!(
            !self.voters.contains(&voter),
            ProvenanceError::VoteAlreadyRecorded
        );

        let mut voters = self.voters.clone();
        voters.push(voter);
        let valid_votes = config.valid_vote_count(&voters, revocations)?;
        self.ready = valid_votes >= usize::from(config.threshold);
        self.voters = voters;
        Ok(())
    }

    pub fn derive_address(config: &Pubkey, release: &Pubkey, config_version: u64) -> (Pubkey, u8) {
        Pubkey::find_program_address(
            &[
                RELEASE_APPROVAL_SEED,
                config.as_ref(),
                release.as_ref(),
                &config_version.to_le_bytes(),
            ],
            &ID,
        )
    }
}

#[account]
#[derive(InitSpace)]
pub struct Revocation {
    pub repository: Pubkey,
    pub revoked_key: Pubkey,
    pub slot: u64,
}

impl Revocation {
    fn is_clear(account: &AccountInfo<'_>) -> bool {
        *account.owner == system_program::ID && account.data_is_empty()
    }

    /// Filters recorded voters using one revocation PDA per voter, in vote order.
    pub fn unrevoked_voters(
        repository: &Pubkey,
        voters: &[Pubkey],
        revocations: &[AccountInfo<'_>],
    ) -> Result<Vec<Pubkey>> {
        require_eq!(
            voters.len(),
            revocations.len(),
            ProvenanceError::InvalidVoteRevocations
        );
        let mut unrevoked = Vec::with_capacity(voters.len());
        for (&voter, revocation) in voters.iter().zip(revocations) {
            let (address, _) = Pubkey::find_program_address(
                &[REVOCATION_SEED, repository.as_ref(), voter.as_ref()],
                &ID,
            );
            require_keys_eq!(
                *revocation.key,
                address,
                ProvenanceError::InvalidVoteRevocations
            );
            if Self::is_clear(revocation) {
                unrevoked.push(voter);
            }
        }
        Ok(unrevoked)
    }
}

#[error_code]
pub enum ProvenanceError {
    #[msg("Repository ID must be nonblank and no longer than 128 UTF-8 bytes")]
    InvalidRepoId,
    #[msg("Repository ID hash does not match its UTF-8 bytes")]
    InvalidRepoIdHash,
    #[msg("Repository must have between 1 and 16 maintainers")]
    InvalidMaintainerCount,
    #[msg("Threshold must be between 1 and the maintainer count")]
    InvalidThreshold,
    #[msg("The default public key is not valid here")]
    InvalidKey,
    #[msg("Maintainer keys must be distinct")]
    DuplicateMaintainer,
    #[msg("Only a registered maintainer may anchor a release")]
    NotMaintainer,
    #[msg("Only the repository authority may revoke a key")]
    NotAuthority,
    #[msg("The maintainer key has been revoked for this repository")]
    RevokedSigner,
    #[msg("Release index must match the next index for this repository")]
    InvalidReleaseIndex,
    #[msg("Repository release counter has reached its limit")]
    ReleaseCountOverflow,
    #[msg("Release must attest to at least one commit")]
    EmptyRelease,
    #[msg("Merkle root must not be all zeroes")]
    EmptyMerkleRoot,
    #[msg("Declared AI share must be between 0 and 10000 basis points")]
    InvalidAiBps,
    #[msg("Upgrade guard configuration version has reached its limit")]
    UpgradeGuardConfigVersionOverflow,
    #[msg("Each recorded voter requires its matching revocation account")]
    InvalidVoteRevocations,
    #[msg("This key has already voted on the release approval")]
    VoteAlreadyRecorded,
    #[msg("A used release approval cannot be cancelled")]
    ReleaseApprovalUsed,
    #[msg("A cancelled release approval cannot be executed")]
    ReleaseApprovalCancelled,
}
