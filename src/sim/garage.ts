import { BAJA_BUG, BEACH_BUGGY, BUGGY, CarModel, MONSTER_TRUCK, PLAYER_MODELS, RACING_TANK, STADIUM_TRUCK, TANK, TROPHY_TRUCK, TRUGGY } from './data';

/** What sort of thing it is, for the menu and for saying which events it suits. Nothing in the physics asks */
export type Kind = 'car' | 'offroad' | 'monster' | 'tank';

/** Everything the player can drive, as the menu shows it. A new vehicle goes in here and turns up in every event that suits its kind */
export const GARAGE: { kind: Kind; title: string; models: CarModel[] }[] = [
  { kind: 'car', title: 'CARS', models: PLAYER_MODELS },
  { kind: 'offroad', title: 'OFF-ROAD', models: [TROPHY_TRUCK, TRUGGY, STADIUM_TRUCK, BUGGY, BAJA_BUG, BEACH_BUGGY] },
  { kind: 'monster', title: 'MONSTER TRUCKS', models: [MONSTER_TRUCK] },
  { kind: 'tank', title: 'TANKS', models: [TANK, RACING_TANK] },
];
export const EVERYTHING: CarModel[] = GARAGE.flatMap((g) => g.models);
export const kindOf = (m: CarModel): Kind => GARAGE.find((g) => g.models.includes(m))!.kind;
