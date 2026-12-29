import type { EntityInput } from '../lib/validation';
import { teamMembers, teams } from '../db/schema';
import { insertEntity, type Tx } from './entities';

const SAMPLES: EntityInput[] = [
  { name: 'Napoleon', isPrivatePerson: false, attributes: [
    { key: 'Experience', type: 'text', value: 'Commanded armies in about 60 battles' },
    { key: 'Known flaw', type: 'text', value: 'Overextends: Russia, 1812' },
    { key: 'Stubbornness', type: 'number', value: 10, unit: '/10' },
  ] },
  { name: 'Claw hammer', isPrivatePerson: false, attributes: [
    { key: 'Skill', type: 'text', value: 'Drives nails, pulls nails' },
    { key: 'Weight', type: 'number', value: 16, unit: 'oz' },
    { key: 'Stubbornness', type: 'number', value: 9, unit: '/10' },
  ] },
  { name: 'Jazz', isPrivatePerson: false, attributes: [
    { key: 'Method', type: 'text', value: 'Improvises over a shared structure' },
    { key: 'Origin', type: 'text', value: 'New Orleans' },
    { key: 'Stubbornness', type: 'number', value: 2, unit: '/10' },
  ] },
];

export async function seedGuest(tx: Tx, userId: string) {
  const [team] = await tx.insert(teams).values({ ownerId: userId, name: 'Launch night crew' }).returning({ id: teams.id });
  for (const [position, sample] of SAMPLES.entries()) {
    const entityId = await insertEntity(tx, userId, sample);
    await tx.insert(teamMembers).values({ teamId: team!.id, entityId, position });
  }
}
