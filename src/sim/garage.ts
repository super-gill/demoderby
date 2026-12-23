import { CarModel, MONSTER_TRUCK, PLAYER_MODELS, RACING_TANK, TANK, TROPHY_TRUCK } from './data';

/** What sort of thing it is, for the menu and for who turns up against it. Nothing in the physics asks */
export type Kind = 'car' | 'offroad' | 'monster' | 'tank';

/** Everything the player can drive, as the menu shows it. A new vehicle goes in here, and can then be taken to every place and every game */
export const GARAGE: { kind: Kind; title: string; models: CarModel[] }[] = [
  { kind: 'car', title: 'CARS', models: PLAYER_MODELS },
  { kind: 'offroad', title: 'OFF-ROAD', models: [TROPHY_TRUCK] },
  { kind: 'monster', title: 'MONSTER TRUCKS', models: [MONSTER_TRUCK] },
  { kind: 'tank', title: 'TANKS', models: [TANK, RACING_TANK] },
];
export const EVERYTHING: CarModel[] = GARAGE.flatMap((g) => g.models);
export const kindOf = (m: CarModel): Kind => GARAGE.find((g) => g.models.includes(m))!.kind;
