/* global jest */
// The module is native: jest.mock('react-native-splashkit', () => require('react-native-splashkit/jest'))
module.exports = {
  hide: jest.fn(() => Promise.resolve()),
  show: jest.fn(() => Promise.resolve()),
  isVisible: jest.fn(() => false),
};
