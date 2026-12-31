import { useCountUp } from '@/lib/motion';

/** A number that counts up to its value (and on to new values when it changes). */
export function CountUp({ value }: { value: number }) {
  return <>{useCountUp(value)}</>;
}
