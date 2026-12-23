import { BAJA_BUG, BEACH_BUGGY, BUGGY, CarModel, HEAVY_MONSTER, HOT_ROD, LIGHT_MONSTER, LIGHT_TROPHY, MONSTER_TRUCK, OLD_MONSTER, PLAYER_MODELS, RACING_TANK, RAID_TRUCK, STADIUM_TRUCK, TANK, THREE_WHEELER, TROPHY_TRUCK, TRUGGY } from './data';

/** What sort of thing it is, for the menu and for who turns up against it. Nothing in the physics asks */
export type Kind = 'car' | 'offroad' | 'monster' | 'tank' | 'odd';

/** Everything the player can drive, as the menu shows it. A new vehicle goes in here and can then be taken to every place and every game */
export const GARAGE: { kind: Kind; title: string; models: CarModel[] }[] = [
  { kind: 'car', title: 'CARS', models: PLAYER_MODELS },
  { kind: 'offroad', title: 'OFF-ROAD', models: [TROPHY_TRUCK, LIGHT_TROPHY, RAID_TRUCK, TRUGGY, STADIUM_TRUCK, BUGGY, BAJA_BUG, BEACH_BUGGY] },
  { kind: 'monster', title: 'MONSTER TRUCKS', models: [MONSTER_TRUCK, LIGHT_MONSTER, HEAVY_MONSTER, OLD_MONSTER] },
  { kind: 'tank', title: 'TANKS', models: [TANK, RACING_TANK] },
  { kind: 'odd', title: 'ODDITIES', models: [THREE_WHEELER, HOT_ROD] },
];
export const EVERYTHING: CarModel[] = GARAGE.flatMap((g) => g.models);
export const kindOf = (m: CarModel): Kind => GARAGE.find((g) => g.models.includes(m))!.kind;
