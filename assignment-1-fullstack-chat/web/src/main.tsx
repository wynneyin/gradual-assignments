import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ApolloProvider } from '@apollo/client';
import { ChatApp } from './App';
import { LoginScreen } from './components/LoginScreen';
import { apolloClient } from './lib/apollo';
import { AuthProvider, useAuth } from './lib/auth';
import { SocketProvider } from './lib/socket';
import './styles.css';

function Root() {
  const { token, user } = useAuth();

  if (!token || !user) return <LoginScreen />;

  return (
    <SocketProvider token={token}>
      <ChatApp user={user} />
    </SocketProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ApolloProvider client={apolloClient}>
      <AuthProvider>
        <Root />
      </AuthProvider>
    </ApolloProvider>
  </StrictMode>,
);
