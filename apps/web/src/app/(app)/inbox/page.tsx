import type { Metadata } from 'next';
import { InboxScreen } from './screen';
export const metadata: Metadata = { title: 'Demo inbox' };
export default function Page() { return <InboxScreen />; }
