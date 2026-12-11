type RecordRef={id:string;client_request_id?:string;title:string;source_kind:string;source_image_sha256:string|null;version_of_archive_id?:string|null}
type SourceRef={id:string;title:string;source_sha256:string}
export function resolveArchivePhotoSource(record:RecordRef,readRecord:(id:string)=>Promise<RecordRef|null>,readSource:(id:string)=>Promise<SourceRef|null>,readByHash:(hash:string)=>Promise<SourceRef[]>):Promise<SourceRef|null>
