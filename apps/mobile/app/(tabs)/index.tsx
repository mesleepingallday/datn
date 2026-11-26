import { vnToday } from '@vr/core';
import { Text, View } from 'react-native';
import { formatDate } from '../../src/lib/format';
import { dateChoices } from '../../src/lib/search-form';

export default function IndexScreen() {
  const [today] = dateChoices(vnToday(), 1);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Text>Tìm chuyến</Text>
      <Text>{formatDate(today!)}</Text>
    </View>
  );
}
