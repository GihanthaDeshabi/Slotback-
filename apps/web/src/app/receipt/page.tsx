import type { Metadata } from 'next';
import { ReceiptScreen } from './screen';
export const metadata: Metadata = { title: 'Your visit' };
export default function Page() { return <ReceiptScreen />; }
