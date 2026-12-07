export interface MonitorItem { external_id:string;source_kind:'post'|'comment';content:string;permalink:string;post_url:string;author_name:string|null;author_id:string|null;group_name:string|null;post_title:string|null }
export function extractMonitorItems(target:{kind:string;name:string}):MonitorItem[];
export function verifyOutgoingText(text:string):number;
export function verifyCommittedComment(text:string):number;
