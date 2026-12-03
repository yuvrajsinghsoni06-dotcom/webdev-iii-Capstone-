import { render, screen } from '@testing-library/react';
import App from './App.jsx';

describe('App', () => {
  it('renders loading session state initially', () => {
    render(<App />);
    expect(screen.getByRole('status')).toHaveTextContent(/loading session/i);
  });
});
