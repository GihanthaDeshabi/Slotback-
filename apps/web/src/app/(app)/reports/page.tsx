import type { Metadata } from 'next';
import { ReportsScreen } from './screen';
export const metadata: Metadata = { title: 'Reports' };
export default function Page() { return <ReportsScreen />; }
