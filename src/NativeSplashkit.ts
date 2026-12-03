import { TurboModuleRegistry, type TurboModule } from 'react-native';

export interface Spec extends TurboModule {
  hide(fade: boolean): Promise<void>;
  show(): Promise<void>;
  isVisible(): boolean;
}

export default TurboModuleRegistry.getEnforcing<Spec>('Splashkit');
