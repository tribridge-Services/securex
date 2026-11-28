import React from 'react';
import {Screen, T} from '../ui';
import {LEGAL} from '../legal';

const TITLES: Record<string, string> = {about: 'About SECUREX', terms: 'Terms of Service', privacy: 'Privacy Policy'};
export default function Legal({doc}: {doc: string}) {
  return <Screen title={TITLES[doc]}><T>{(LEGAL[doc] ?? '').replace(/^#+\s*/gm, '')}</T></Screen>;
}
