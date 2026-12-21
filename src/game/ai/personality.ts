import { Rng } from '../../sim/vec';

/**
 * A driver's character. Every AI profile reads these, so the same driver behaves
 * consistently across event types: a cautious racer is also a cautious derby driver.
 */
export interface Personality {
  /** 0..1 how close to the limit they drive: corner speed, braking points, line accuracy */
  skill: number;
  /** 0..1 willingness to make contact: rams, holds the line instead of yielding, dive-bombs */
  aggression: number;
  /** 0..1 self-preservation: protects the front, yields at the crossover, backs off when damaged */
  caution: number;
  /** 0..1 how repeatable they are; low = wobbly lines and late brakes */
  consistency: number;
}

export function rollPersonality(rng: Rng, bias: Partial<Personality> = {}): Personality {
  const r = (lo: number, hi: number) => lo + (hi - lo) * rng.next();
  return {
    skill: bias.skill ?? r(0.45, 0.95),
    aggression: bias.aggression ?? r(0.2, 0.95),
    caution: bias.caution ?? r(0.15, 0.9),
    consistency: bias.consistency ?? r(0.5, 1),
  };
}

/** a short readable tag for the HUD/results */
export function describe(p: Personality) {
  if (p.aggression > 0.75 && p.caution < 0.4) return 'Wrecker';
  if (p.skill > 0.8 && p.caution > 0.55) return 'Racer';
  if (p.caution > 0.7) return 'Survivor';
  if (p.skill < 0.55) return 'Rookie';
  return p.aggression > 0.55 ? 'Brawler' : 'Steady';
}
