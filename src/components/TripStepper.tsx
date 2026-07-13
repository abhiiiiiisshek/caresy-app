import { StyleSheet, Text, View } from 'react-native';

import { stepIndex, TRIP_STATUS_LABEL, TRIP_STEPS, type TripStatus } from '@/lib/trips';

// Horizontal progress stepper driven by the server-authoritative trip status.
// The active + completed legs are filled; upcoming legs are muted.
export function TripStepper({ status }: { status: TripStatus | null }) {
  const active = stepIndex(status);
  const cancelled = status === 'cancelled';

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {TRIP_STEPS.map((step, i) => {
          const reached = !cancelled && i <= active;
          return (
            <View key={step} style={styles.stepCol}>
              {i > 0 && (
                <View
                  style={[styles.connector, reached ? styles.connectorOn : styles.connectorOff]}
                />
              )}
              <View style={[styles.dot, reached ? styles.dotOn : styles.dotOff]} />
              <Text style={[styles.label, reached ? styles.labelOn : styles.labelOff]}>
                {TRIP_STATUS_LABEL[step]}
              </Text>
            </View>
          );
        })}
      </View>
      {cancelled && <Text style={styles.cancelled}>Trip cancelled</Text>}
    </View>
  );
}

const DOT = 16;

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  row: { flexDirection: 'row' },
  stepCol: { flex: 1, alignItems: 'center' },
  connector: {
    position: 'absolute',
    top: DOT / 2 - 1,
    right: '50%',
    left: '-50%',
    height: 2,
  },
  connectorOn: { backgroundColor: '#208AEF' },
  connectorOff: { backgroundColor: '#D3D8DE' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
  dotOn: { backgroundColor: '#208AEF' },
  dotOff: { backgroundColor: '#D3D8DE' },
  label: { marginTop: 6, fontSize: 10, textAlign: 'center' },
  labelOn: { color: '#0B1B2B', fontWeight: '600' },
  labelOff: { color: '#8A97A6' },
  cancelled: { color: '#E5484D', fontWeight: '600', textAlign: 'center' },
});
