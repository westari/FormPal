/**
 * components/onboarding/FormPalLogo.tsx
 *
 * The REAL FormPal logo (Ari's own design, file `formpallogo.html`): four rounded camera-viewfinder corners around a person curling a dumbbell, white. It is
 * drawn from that file's own shapes (the four corner strokes, and the person as the file's own mask image) and saved once as assets/images/formpal-logo.png
 * (white on a transparent background, 1012 x 1012), so it sits on any dark background. No wordmark: the logo is the picture.
 */
import React from 'react';
import { Image, View } from 'react-native';

import { INLINE_PICS } from '../../constants/onbInline.generated';

const LOGO = require('../../assets/images/formpal-logo.png');
// (2026-12-19) the same logo drawn dark, for light screens (the white one is invisible on white); built into the app, so it shows at once
const LOGO_DARK = INLINE_PICS['formpal-logo-dark.png'] ?? require('../../assets/images/formpal-logo-dark.png');

export default function FormPalLogo({ size = 128, tone = 'light' }: { size?: number; tone?: 'light' | 'dark' }) {
  return (
    <View accessibilityRole="image" accessibilityLabel="FormPal" style={{ width: size, height: size }}>
      <Image source={tone === 'dark' ? LOGO_DARK : LOGO} style={{ width: size, height: size }} resizeMode="contain" testID="formpal-logo" />
    </View>
  );
}
