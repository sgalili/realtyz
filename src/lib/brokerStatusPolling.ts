/** Failed status polls back off 5s → 10s → 20s → 40s → 60s cap, so a struggling backend is not hammered by every card. */
export const brokerStatusErrorDelay = (failures: number) => Math.min(5000 * 2 ** Math.max(0, failures - 1), 60000);
