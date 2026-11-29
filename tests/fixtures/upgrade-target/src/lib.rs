use anchor_lang::prelude::*;
use anchor_lang::solana_program::{entrypoint, entrypoint::ProgramResult};

entrypoint!(process_instruction);

fn process_instruction(
    _program_id: &Pubkey,
    _accounts: &[AccountInfo<'_>],
    _instruction_data: &[u8],
) -> ProgramResult {
    if cfg!(feature = "version-two") {
        msg!("upgrade demo version 2");
    } else {
        msg!("upgrade demo version 1");
    }
    Ok(())
}
