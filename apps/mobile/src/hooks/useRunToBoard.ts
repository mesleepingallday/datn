import { useNavigation } from 'expo-router';
import { useEffect } from 'react';
import { runToBoard } from '../lib/run-to-board';
import { useLiveStatus } from '../state/live';
import { useTrain, useTrainRuns } from '../state/queries';

type TrainNavigation = { setParams(params: { service: string }): void };

/**
 * A station's board opens a train with a boarding station but no date. This puts the run to board there in the
 * link, as if it had been asked for, so that the page stays with it once the train has left. True until then.
 */
export function useRunToBoard(code: string, from: string | undefined, service: string | undefined): boolean {
  const navigation = useNavigation<TrainNavigation>();
  const { serverNow } = useLiveStatus();
  const train = useTrain(code);
  const runs = useTrainRuns(code);

  const undated = from !== undefined && service === undefined;
  // Not `isPending`: runs kept from an earlier visit have the delays of then.
  const asking = !runs.isFetchedAfterMount;
  const run =
    undated && train.data && !asking ? runToBoard(train.data, from, runs.data?.runs ?? [], serverNow()) : undefined;
  useEffect(() => {
    if (run) navigation.setParams({ service: run });
  }, [navigation, run]);
  return undated && (asking || run !== undefined);
}
