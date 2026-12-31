import type { Metadata } from 'next';
import { RecordScreen } from './screen';
export const metadata: Metadata = { title: 'Recovery' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <RecordScreen id={(await params).id} />; }
