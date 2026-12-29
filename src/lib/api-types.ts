import type { Attribute } from './types';

export type EntityDto = { id: string; name: string; isPrivatePerson: boolean; attributes: Attribute[] };
export type TeamDto = { id: string; name: string; memberIds: string[] };
export type State = { entities: EntityDto[]; teams: TeamDto[] };
