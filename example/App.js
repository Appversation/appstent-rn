import { StatusBar } from 'expo-status-bar';
import { Button, StyleSheet, View, Text } from 'react-native';
import { AppstentView, ViewContent, useViewContent } from '@appstent/react-native';

// Configure the SDK at startup with your API key and content environment.
ViewContent.configure({
  apiKey: 'GOMBHgTGLD4tz8OzwuDY71anlPpIGIb88gvUCb60',
  contentEnvironment: 'prod',
});

export default function App() {
  const { viewContent, isLoading, isRefreshing, error, refresh } = useViewContent('Hello');

  return (
    <View style={styles.container}>
      {isLoading && <Text style={styles.text}>Loading content…</Text>}
      {error && <Text style={styles.text}>{error.message}</Text>}
      {viewContent && <AppstentView viewContent={viewContent} />}
      {(viewContent || error) && (
        <Button
          title={isRefreshing ? 'Refreshing…' : error ? 'Retry' : 'Refresh'}
          onPress={refresh}
          disabled={isRefreshing}
        />
      )}
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    padding: 20,
    marginTop: 50,
  },
  text: {
    fontSize: 20,
    color: '#000',
    textAlign: 'center',
  },
});
