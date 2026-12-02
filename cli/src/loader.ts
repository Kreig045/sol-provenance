import { type Connection, PublicKey } from '@solana/web3.js';
import { slotSchema } from './model.js';

export const LOADER_V3 = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');
const BUFFER_HEADER_BYTES = 37;
const PROGRAM_BYTES = 36;
const PROGRAM_DATA_HEADER_BYTES = 45;

function authority(data: Buffer, offset: number): PublicKey | null {
  const tag = data[offset];
  if (tag === 0) return null;
  if (tag !== 1) throw new Error('Invalid loader-v3 authority');
  return new PublicKey(data.subarray(offset + 1, offset + 33));
}

export interface ProgramDeployment {
  programData: PublicKey;
  slot: number;
  upgradeAuthority: PublicKey | null;
}

export async function readProgramDeployment(
  connection: Pick<Connection, 'getMultipleAccountsInfo'>, target: PublicKey,
): Promise<ProgramDeployment | undefined> {
  const [programData] = PublicKey.findProgramAddressSync([target.toBuffer()], LOADER_V3);
  const [program, data] = await connection.getMultipleAccountsInfo([target, programData]);
  if (!program || !data) return undefined;
  if (!program.owner.equals(LOADER_V3) || !program.executable || program.data.length !== PROGRAM_BYTES
    || program.data.readUInt32LE(0) !== 2 || !program.data.subarray(4).equals(programData.toBuffer())) {
    throw new Error('Invalid loader-v3 Program account');
  }
  if (!data.owner.equals(LOADER_V3) || data.executable || data.data.length < PROGRAM_DATA_HEADER_BYTES
    || data.data.readUInt32LE(0) !== 3) {
    throw new Error('Invalid loader-v3 ProgramData account');
  }
  return { programData, slot: slotSchema.parse(Number(data.data.readBigUInt64LE(4))), upgradeAuthority: authority(data.data, 12) };
}

export async function readUpgradeBuffer(connection: Pick<Connection, 'getAccountInfo'>, address: PublicKey) {
  const buffer = await connection.getAccountInfo(address);
  if (!buffer) return undefined;
  if (!buffer.owner.equals(LOADER_V3) || buffer.executable || buffer.data.length < BUFFER_HEADER_BYTES
    || buffer.data.readUInt32LE(0) !== 1) {
    throw new Error('Invalid loader-v3 Buffer account');
  }
  return { authority: authority(buffer.data, 4), executable: buffer.data.subarray(BUFFER_HEADER_BYTES) };
}
