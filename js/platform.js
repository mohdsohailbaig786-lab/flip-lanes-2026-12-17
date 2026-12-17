/*
 * platform.js - portal bridge. STUBS ONLY.
 *
 * Every function here is a no-op. There is no real portal SDK, no ads,
 * no tracking and no network call in this file.
 * When a portal SDK is added later, replace the bodies here only.
 * Keep the names the same, because game.js calls them.
 */
(function (root) {
  'use strict';

  function resolved(value) {
    return Promise.resolve(value);
  }

  root.FLPlatform = {
    /* STUB: called when a playable session starts (first tap / start). */
    gameplayStart: function () {},

    /* STUB: called on pause, game over and menu. */
    gameplayStop: function () {},

    /* STUB: called on a good moment, for example a new best score. */
    happyTime: function () {},

    /* STUB: rewarded ad break. Returns false, so no reward is ever granted. */
    rewardedBreak: function () {
      return resolved(false);
    },

    /* STUB: interstitial ad break between runs. Does nothing. */
    interstitialBreak: function () {
      return resolved(false);
    }
  };
}(typeof window !== 'undefined' ? window : this));
