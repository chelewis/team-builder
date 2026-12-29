import { teamMembers, teams } from '../db/schema';
import { insertEntity, type Tx } from './entities';
import { SAMPLES } from './samples';

export async function seedGuest(tx: Tx, userId: string) {
  const [team] = await tx.insert(teams).values({ ownerId: userId, name: 'Launch night crew' }).returning({ id: teams.id });
  for (const [position, sample] of SAMPLES.entries()) {
    const entityId = await insertEntity(tx, userId, sample);
    await tx.insert(teamMembers).values({ teamId: team!.id, entityId, position });
  }
}
