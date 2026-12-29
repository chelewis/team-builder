import type { EntityInput } from '../lib/validation';

export const SAMPLES: EntityInput[] = [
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
