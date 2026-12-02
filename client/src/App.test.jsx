import { render, screen } from '@testing-library/react';
import App from './App.jsx';

describe('App', () => {
  it('renders StudyHub heading', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /studyhub/i })).toBeInTheDocument();
  });
});
