import { router } from 'expo-router';
import { ChevronRight, TriangleAlert } from 'lucide-react-native';
import { Icon } from '../ui/icon';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';

/** A warning that opens an incident's page; the whole text is its accessible name. */
function AlertLink({ text, incidentId }: { text: string; incidentId: string }) {
  return (
    <Tap
      className="min-h-12 flex-row items-center gap-2 rounded-control bg-danger-soft px-3 py-2"
      onPress={() => router.push({ pathname: '/incident/[id]', params: { id: incidentId } })}
      accessibilityRole="link"
      accessibilityLabel={text}
    >
      <Icon as={TriangleAlert} size={20} className="text-danger" />
      <Text variant="footnote" className="flex-1 font-medium text-danger">
        {text}
      </Text>
      <Icon as={ChevronRight} size={18} className="text-danger" />
    </Tap>
  );
}

export { AlertLink };
