import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RichText } from './RichText';
import type { User } from '../types';

const members: User[] = [
  {
    id: 'u1',
    name: 'Lynne Chen',
    username: 'lynne',
    title: 'Community Programs',
    avatarColor: '#FB7185',
  },
];

describe('RichText', () => {
  it('renders bold, code, links and mentions', () => {
    render(
      <RichText
        content={'**Bold** and `code` see https://example.com and @lynne'}
        members={members}
      />,
    );

    expect(screen.getByText('Bold').tagName).toBe('STRONG');
    expect(screen.getByText('code').tagName).toBe('CODE');
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      'https://example.com',
    );
    expect(screen.getByText('@Lynne')).toHaveClass('mention');
  });

  it('renders bullet lists', () => {
    render(<RichText content={'- one\n- two'} members={members} />);

    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('does not inject raw HTML', () => {
    const { container } = render(
      <RichText content={'<img src=x onerror=alert(1)>'} members={members} />,
    );

    expect(container.querySelector('img')).toBeNull();
    expect(container).toHaveTextContent('<img src=x onerror=alert(1)>');
  });

  it('leaves unknown mentions as plain text', () => {
    render(<RichText content={'Hi @nobody'} members={members} />);

    expect(screen.getByText('Hi @nobody')).toBeInTheDocument();
    expect(document.querySelector('.mention')).toBeNull();
  });
});
