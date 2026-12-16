import { expect, it, jest } from '@jest/globals';

jest.mock('../NativeSplashkit', () => ({}));

it('the shipped Jest mock covers every export', () => {
  const real = require('../index');
  const mock = require('react-native-splashkit/jest');
  expect(Object.keys(mock).sort()).toEqual(Object.keys(real).sort());
});
