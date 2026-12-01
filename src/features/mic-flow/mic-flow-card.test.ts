import React from 'react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { DRAWER_EXPAND_DURATION_MS } from './drawer-expand';
import { FLOW_PULSE_PAUSE_MS } from './flow-pulse';
import { MicFlowCard } from './MicFlowCard';

const state = {
  status: 'needs_rep_today' as const,
  current_flow: 2,
  best_flow: 5,
  saves_available: 1,
  last_qualified_day: '2026-09-03',
  timezone: 'America/Chicago',
};

function textContent(node: unknown): string {
  if (typeof node === 'string') {
    return node;
  }
  if (!node || typeof node !== 'object') {
    return '';
  }
  const children = (node as { children?: unknown[] }).children ?? [];
  return children.map(textContent).join(' ');
}

let renderedTrees: ReactTestRenderer[] = [];

function renderCard(props: Partial<React.ComponentProps<typeof MicFlowCard>>): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(MicFlowCard, { loading: false, snapshot: null, ...props }));
  });
  renderedTrees.push(tree);
  return tree;
}

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  jest.useRealTimers();
});

describe('MicFlowCard', () => {
  it('starts collapsed and expands and collapses authoritative details', () => {
    jest.useFakeTimers();
    const tree = renderCard({ loading: false, snapshot: state });
    const toggle = tree.root.findByProps({ testID: 'mic-flow-toggle' });
    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    expect(textContent(tree.toJSON())).toContain('Flow: 2 days');
    expect(textContent(tree.toJSON())).not.toContain('Keep the mic hot. One rep today.');

    act(() => toggle.props.onPress());
    expect(tree.root.findByProps({ testID: 'mic-flow-toggle' }).props.accessibilityState).toEqual({ expanded: true });
    expect(textContent(tree.toJSON())).toContain('Keep the mic hot. One rep today.');
    expect(textContent(tree.toJSON())).toContain('5 days');

    act(() => tree.root.findByProps({ testID: 'mic-flow-toggle' }).props.onPress());
    // The drawer now shrinks smoothly rather than vanishing instantly — the
    // details section stays mounted (so it has something to animate shut
    // from) until the collapse finishes, matching the reference drawer's own
    // reverse-of-expand timing, then unmounts.
    expect(tree.root.findAllByProps({ testID: 'mic-flow-details' }).length).toBeGreaterThan(0);
    act(() => { jest.advanceTimersByTime(DRAWER_EXPAND_DURATION_MS + 1); });
    expect(tree.root.findAllByProps({ testID: 'mic-flow-details' })).toHaveLength(0);
  });

  it('renders loading and unavailable without fabricated counts', () => {
    const loadingTree = renderCard({ loading: true, snapshot: null });
    const unavailableTree = renderCard({ loading: false, snapshot: null });
    expect(textContent(loadingTree.toJSON())).toContain('Checking');
    const unavailable = textContent(unavailableTree.toJSON());
    expect(unavailable).toContain('Flow status pending');
    expect(unavailable).not.toContain('0 days');

    const notStartedTree = renderCard({ loading: false, snapshot: { ...state, status: 'not_started' } });
    expect(textContent(notStartedTree.toJSON())).toContain('Start your Flow.');

    act(() => unavailableTree.root.findByProps({ testID: 'mic-flow-toggle' }).props.onPress());
    expect(textContent(unavailableTree.toJSON())).toContain('Flow is unavailable right now.');
    expect(textContent(unavailableTree.toJSON())).not.toContain('0 days');
  });

  it('keeps Best visible while hiding stale current Flow for reset-pending state', () => {
    const tree = renderCard({
      loading: false,
      snapshot: { ...state, status: 'reset_pending', current_flow: 8, best_flow: 13 },
    });
    act(() => tree.root.findByProps({ testID: 'mic-flow-toggle' }).props.onPress());
    const text = textContent(tree.toJSON());
    expect(text).toContain('13 days');
    expect(text).not.toContain('Flow: 8 days');
    expect(text).not.toMatch(/alive|protected/i);
    expect(text).not.toContain('Flow: 0 days');
  });

  describe('the occasional "Flow: N days" highlight', () => {
    it('does not throw and loops without leaking timers while a current-Flow count is showing', () => {
      jest.useFakeTimers();
      renderCard({ loading: false, snapshot: state });
      expect(() => {
        act(() => { jest.advanceTimersByTime(FLOW_PULSE_PAUSE_MS * 3 + 5000); });
      }).not.toThrow();
    });

    it('never schedules a pulse while loading, unavailable, or showing a title instead of a count', () => {
      jest.useFakeTimers();
      renderCard({ loading: true, snapshot: null });
      renderCard({ loading: false, snapshot: null });
      renderCard({ loading: false, snapshot: { ...state, status: 'not_started' } });
      act(() => { jest.advanceTimersByTime(FLOW_PULSE_PAUSE_MS * 3 + 5000); });
      expect(jest.getTimerCount()).toBe(0);
    });

    it('never schedules a pulse under reduced motion, even with a current-Flow count showing', () => {
      jest.useFakeTimers();
      renderCard({ loading: false, reducedMotion: true, snapshot: state });
      act(() => { jest.advanceTimersByTime(FLOW_PULSE_PAUSE_MS * 3 + 5000); });
      expect(jest.getTimerCount()).toBe(0);
    });

    it('stops cleanly on unmount — advancing well past several cycles afterward never throws', () => {
      jest.useFakeTimers();
      const tree = renderCard({ loading: false, snapshot: state });
      act(() => { jest.advanceTimersByTime(100); });
      act(() => { tree.unmount(); });
      expect(() => {
        act(() => { jest.advanceTimersByTime(FLOW_PULSE_PAUSE_MS * 5); });
      }).not.toThrow();
    });
  });
});
