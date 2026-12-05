import { useEffect, useState } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';
import { hide, isVisible, show } from 'react-native-splashkit';

export default function App() {
  const [visible, setVisible] = useState(isVisible());

  useEffect(() => {
    // Hold 4 s so example/launch-matrix/run.sh can see the splash on every launch path.
    const t = setTimeout(
      () => hide({ fade: true }).then(() => setVisible(isVisible())),
      4000
    );
    return () => clearTimeout(t);
  }, []);

  const reshow = async () => {
    await show();
    setVisible(isVisible());
    setTimeout(
      () => hide({ fade: true }).then(() => setVisible(isVisible())),
      1500
    );
  };

  return (
    <View style={styles.container}>
      <Text>Splash visible: {String(visible)}</Text>
      <Button title="Show splash for 1.5 s" onPress={reshow} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
