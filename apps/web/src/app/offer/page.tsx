import type { Metadata } from 'next';
import { OfferScreen } from './screen';
// Generic on purpose: a link preview must not reveal the visit.
export const metadata: Metadata = { title: 'Your offer' };
export default function Page() { return <OfferScreen />; }
