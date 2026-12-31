import type { Metadata } from 'next';
import { JoinScreen } from './screen';
export const metadata: Metadata = { title: 'Join the waitlist' };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) { return <JoinScreen slug={(await params).slug} />; }
