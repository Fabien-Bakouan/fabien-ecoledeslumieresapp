export const state = { session: null, userId: undefined, me: null, settings: {}, commissions: [], myCommissions: [], pendingCount: 0, counters: {}, marks: {}, navStack: [], focusMsg: null };

/** Le fondateur a tous les droits ; un autre admin n'a que ceux qui lui ont été donnés. */
export const can = (k) => !!state.me && state.me.status === 'approved' && state.me.role === 'admin' && (!!state.me.is_super || !!(state.me.permissions || {})[k]);
