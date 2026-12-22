import 'expo-notifications';
import { registerRootComponent } from 'expo';

import App from './App';

// Register the root component before notification handlers run.
registerRootComponent(App);
