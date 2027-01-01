import { formatCount } from '@/lib/format';
import { useCountUp } from '@/lib/motion';

/** A number that counts up to its value (and on to new values when it changes), with separators. */
export function CountUp({ value }: { value: number }) {
  return <>{formatCount(useCountUp(value))}</>;
}
