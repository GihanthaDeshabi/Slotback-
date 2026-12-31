import type { Metadata } from 'next';
import { WaitlistScreen } from './screen';
export const metadata: Metadata = { title: 'Waitlist' };
export default function Page() { return <WaitlistScreen />; }
