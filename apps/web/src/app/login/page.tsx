import type { Metadata } from 'next';
import { LoginScreen } from './screen';
export const metadata: Metadata = { title: 'Sign in' };
export default function Page() { return <LoginScreen />; }
