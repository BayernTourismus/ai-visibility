import { redirect } from 'next/navigation';
import { pageSession } from '@/lib/auth';
import { Login } from '@/components/access';

export default async function LoginPage() {
  const { first, user } = await pageSession();
  if (user) redirect('/');
  return (
    <Login
      first={first}
      codeRequired={!!process.env.SETUP_TOKEN || process.env.NODE_ENV === 'production'}
    />
  );
}
