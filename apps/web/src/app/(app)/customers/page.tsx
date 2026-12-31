import type { Metadata } from 'next';
import { CustomersScreen } from './screen';
export const metadata: Metadata = { title: 'Customers' };
export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) { return <CustomersScreen initialId={(await searchParams).id} />; }
