import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import AuthPage from '../pages/AuthPage.jsx';

describe('AuthPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('submits login credentials and shows API error on failure', async () => {
    vi.spyOn(api, 'post').mockImplementation((url) => {
      if (url === '/auth/refresh') {
        return Promise.reject(new Error('No session'));
      }
      if (url === '/auth/login') {
        return Promise.reject({
          response: { data: { error: { message: 'Invalid email or password' } } },
        });
      }
      return Promise.resolve({ data: {} });
    });

    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <MemoryRouter>
            <AuthPage mode="login" />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'student@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'wrongpass' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password');
    });
  });

  it('renders register mode with name, email, and password fields', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(new Error('No session'));
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <MemoryRouter>
            <AuthPage mode="register" />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );

    expect(await screen.findByLabelText(/full name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create account/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/auth/refresh');
    });
  });
});
