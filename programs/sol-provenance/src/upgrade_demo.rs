use crate::{ProvenanceError, Release, Repository, RELEASE_SEED, REPOSITORY_SEED};
use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    bpf_loader_upgradeable::{self as loader, UpgradeableLoaderState},
    program::invoke_signed,
};
use solana_sha256_hasher::hash;

const AUTHORITY_SEED: &[u8] = b"demo-upgrade";
const APPROVAL_SEED: &[u8] = b"demo-approval";

#[derive(Accounts)]
pub struct ApproveDemoUpgrade<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        seeds = [REPOSITORY_SEED, repository.authority.as_ref(), repository.repo_id_hash.as_ref()],
        bump = repository.bump,
        has_one = authority @ ProvenanceError::NotAuthority,
    )]
    pub repository: Account<'info, Repository>,
    #[account(
        seeds = [RELEASE_SEED, repository.key().as_ref(), release.release_index.to_le_bytes().as_ref()],
        bump,
        has_one = repository,
    )]
    pub release: Account<'info, Release>,
    /// CHECK: The executable and ProgramData accounts belong to loader-v3.
    #[account(executable, owner = loader::ID)]
    pub target_program: UncheckedAccount<'info>,
    /// CHECK: The address identifies the target's loader-v3 ProgramData.
    #[account(address = loader::get_program_data_address(&target_program.key()), owner = loader::ID)]
    pub program_data: UncheckedAccount<'info>,
    /// CHECK: This PDA holds the upgrade authority without allocating account data.
    #[account(seeds = [AUTHORITY_SEED, repository.key().as_ref(), target_program.key().as_ref()], bump)]
    pub upgrade_authority: UncheckedAccount<'info>,
    #[account(
        init,
        payer = authority,
        space = DemoUpgradeApproval::DISCRIMINATOR.len() + DemoUpgradeApproval::INIT_SPACE,
        seeds = [APPROVAL_SEED, release.key().as_ref(), target_program.key().as_ref()],
        bump,
    )]
    pub approval: Account<'info, DemoUpgradeApproval>,
    pub system_program: Program<'info, System>,
}

impl ApproveDemoUpgrade<'_> {
    pub fn approve(&mut self, executable_len: u32) -> Result<()> {
        let executable_hash = approved_hash(&self.release)?;
        let deployment_slot = deployment_slot(
            &self.target_program,
            &self.program_data,
            self.upgrade_authority.key(),
        )?;
        require!(
            executable_len > 0
                && UpgradeableLoaderState::size_of_programdata(executable_len as usize)
                    <= self.program_data.data_len(),
            DemoUpgradeError::InvalidExecutableLength
        );
        self.approval.set_inner(DemoUpgradeApproval {
            executable_hash,
            executable_len,
            deployment_slot,
            used: false,
        });
        Ok(())
    }
}

#[derive(Accounts)]
pub struct ExecuteDemoUpgrade<'info> {
    #[account(
        seeds = [REPOSITORY_SEED, repository.authority.as_ref(), repository.repo_id_hash.as_ref()],
        bump = repository.bump,
    )]
    pub repository: Account<'info, Repository>,
    #[account(
        seeds = [RELEASE_SEED, repository.key().as_ref(), release.release_index.to_le_bytes().as_ref()],
        bump,
        has_one = repository,
    )]
    pub release: Account<'info, Release>,
    /// CHECK: The target is executable loader-v3 code.
    #[account(mut, executable, owner = loader::ID)]
    pub target_program: UncheckedAccount<'info>,
    /// CHECK: The address identifies the target's loader-v3 ProgramData.
    #[account(mut, address = loader::get_program_data_address(&target_program.key()), owner = loader::ID)]
    pub program_data: UncheckedAccount<'info>,
    /// CHECK: Loader ownership and buffer state are checked before hashing.
    #[account(mut, owner = loader::ID @ DemoUpgradeError::InvalidBuffer)]
    pub buffer: UncheckedAccount<'info>,
    /// CHECK: The PDA signs only the checked loader instruction.
    #[account(seeds = [AUTHORITY_SEED, repository.key().as_ref(), target_program.key().as_ref()], bump)]
    pub upgrade_authority: UncheckedAccount<'info>,
    /// CHECK: Refunds from the loader go to the repository authority.
    #[account(mut, address = repository.authority)]
    pub spill: UncheckedAccount<'info>,
    #[account(mut, seeds = [APPROVAL_SEED, release.key().as_ref(), target_program.key().as_ref()], bump)]
    pub approval: Account<'info, DemoUpgradeApproval>,
    pub rent: Sysvar<'info, Rent>,
    pub clock: Sysvar<'info, Clock>,
    /// CHECK: This is the fixed loader-v3 program.
    #[account(address = loader::ID, executable)]
    pub loader_program: UncheckedAccount<'info>,
}

impl ExecuteDemoUpgrade<'_> {
    pub fn execute(&mut self, authority_bump: u8) -> Result<()> {
        require!(!self.approval.used, DemoUpgradeError::ApprovalUsed);
        let authority = self.upgrade_authority.key();
        let current_slot = deployment_slot(&self.target_program, &self.program_data, authority)?;
        require_eq!(
            current_slot,
            self.approval.deployment_slot,
            DemoUpgradeError::StaleApproval
        );
        self.validate_buffer(authority)?;
        self.invoke_loader(authority_bump)?;
        self.approval.used = true;
        Ok(())
    }

    fn validate_buffer(&self, authority: Pubkey) -> Result<()> {
        let data = self.buffer.try_borrow_data()?;
        match loader_state(&data)? {
            UpgradeableLoaderState::Buffer {
                authority_address: Some(buffer_authority),
            } if buffer_authority == authority => {}
            _ => return err!(DemoUpgradeError::InvalidBuffer),
        }
        let code = data
            .get(UpgradeableLoaderState::size_of_buffer_metadata()..)
            .ok_or(DemoUpgradeError::InvalidBuffer)?;
        require_eq!(
            code.len(),
            self.approval.executable_len as usize,
            DemoUpgradeError::InvalidExecutableLength
        );
        require!(
            hash(code).to_bytes() == self.approval.executable_hash,
            DemoUpgradeError::ExecutableMismatch
        );
        Ok(())
    }

    fn invoke_loader(&self, authority_bump: u8) -> Result<()> {
        let repository = self.repository.key();
        let target = self.target_program.key();
        let instruction = loader::upgrade(
            &target,
            &self.buffer.key(),
            &self.upgrade_authority.key(),
            &self.spill.key(),
        );
        let accounts = [
            self.program_data.to_account_info(),
            self.target_program.to_account_info(),
            self.buffer.to_account_info(),
            self.spill.to_account_info(),
            self.rent.to_account_info(),
            self.clock.to_account_info(),
            self.upgrade_authority.to_account_info(),
            self.loader_program.to_account_info(),
        ];
        invoke_signed(
            &instruction,
            &accounts,
            &[&[
                AUTHORITY_SEED,
                repository.as_ref(),
                target.as_ref(),
                &[authority_bump],
            ]],
        )?;
        Ok(())
    }
}

pub(super) fn approved_hash(release: &Release) -> Result<[u8; 32]> {
    release
        .attestation
        .artifact_hash
        .ok_or_else(|| error!(DemoUpgradeError::MissingArtifact))
}

fn loader_state(data: &[u8]) -> Result<UpgradeableLoaderState> {
    bincode::deserialize(data).map_err(|_| error!(DemoUpgradeError::InvalidLoaderState))
}

pub(super) fn program_data_address(target_program: &UncheckedAccount<'_>) -> Result<Pubkey> {
    match loader_state(&target_program.try_borrow_data()?)? {
        UpgradeableLoaderState::Program {
            programdata_address,
        } => Ok(programdata_address),
        _ => err!(DemoUpgradeError::MismatchedProgramData),
    }
}

pub(super) fn deployment_slot(
    target_program: &UncheckedAccount<'_>,
    program_data: &UncheckedAccount<'_>,
    authority: Pubkey,
) -> Result<u64> {
    require_keys_eq!(
        program_data_address(target_program)?,
        program_data.key(),
        DemoUpgradeError::MismatchedProgramData
    );
    match loader_state(&program_data.try_borrow_data()?)? {
        UpgradeableLoaderState::ProgramData {
            slot,
            upgrade_authority_address: Some(owner),
        } if owner == authority => Ok(slot),
        _ => err!(DemoUpgradeError::InvalidUpgradeAuthority),
    }
}

#[account]
#[derive(InitSpace)]
pub struct DemoUpgradeApproval {
    pub executable_hash: [u8; 32],
    pub executable_len: u32,
    pub deployment_slot: u64,
    pub used: bool,
}

#[error_code(offset = 7000)]
pub enum DemoUpgradeError {
    #[msg("The release must have an executable hash")]
    MissingArtifact,
    #[msg("The executable length must match the approval and fit in the target ProgramData")]
    InvalidExecutableLength,
    #[msg("Loader-v3 account data is invalid")]
    InvalidLoaderState,
    #[msg("The target's upgrade authority must be the guard PDA")]
    InvalidUpgradeAuthority,
    #[msg("The buffer must be controlled by the guard PDA")]
    InvalidBuffer,
    #[msg("The executable hash differs from the approved release")]
    ExecutableMismatch,
    #[msg("The program changed after this upgrade was approved")]
    StaleApproval,
    #[msg("The upgrade approval has already been used")]
    ApprovalUsed,
    #[msg("The target program does not point to the supplied ProgramData account")]
    MismatchedProgramData,
}
