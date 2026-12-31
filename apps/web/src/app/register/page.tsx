import type { Metadata } from 'next';
import { RegisterScreen } from './screen';
export const metadata: Metadata = { title: 'Register your studio' };
export default function Page() { return <RegisterScreen />; }
