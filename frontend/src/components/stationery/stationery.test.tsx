import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TallyCounter } from './index';

describe('TallyCounter', () => {
  it('renders 0 count label when count is 0', () => {
    render(<TallyCounter count={0} label="runs" />);
    const tally = screen.getByRole('img');
    expect(tally).toHaveAttribute('aria-label', 'Tally count: 0 runs');
    expect(tally).toHaveTextContent('0 runs');
  });

  it('renders tally clusters for non-zero counts with geometric SVG lines and tabular label', () => {
    const { container } = render(<TallyCounter count={7} label="duties" />);
    const tally = screen.getByRole('img');
    expect(tally).toHaveAttribute('aria-label', 'Tally count: 7 duties');
    expect(screen.getByText('7 duties')).toBeInTheDocument();

    // 7 = 1 full cluster (5 lines: 4 vertical + 1 diagonal) + 1 remainder cluster (2 vertical lines)
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBe(2);
    expect(svgs[0].querySelectorAll('line').length).toBe(5);
    expect(svgs[1].querySelectorAll('line').length).toBe(2);
  });

  it('renders a single 5-stroke cluster for count of 5 with tabular count label', () => {
    const { container } = render(<TallyCounter count={5} label="instances" />);
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBe(1);
    expect(svgs[0].querySelectorAll('line').length).toBe(5);
    expect(screen.getByText('5 instances')).toBeInTheDocument();
  });

  it('renders correct cluster count for multiples of 5', () => {
    const { container } = render(<TallyCounter count={15} />);
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBe(3);
  });
});
