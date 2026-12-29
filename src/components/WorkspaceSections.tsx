import type {ReactNode} from 'react'
export function WorkspaceHeader({title,children,actions,className=''}:{title:string;children?:ReactNode;actions?:ReactNode;className?:string}){
 return <header className={'page-intro workspace-header '+className}><div><h1>{title}</h1>{children}</div>{actions&&<div className="workspace-header-actions">{actions}</div>}</header>
}
export function WorkspaceSections<T extends string>({label,items,value,onChange}:{label:string;items:readonly {id:T;label:string}[];value:T;onChange:(value:T)=>void}){
 return <nav className="workspace-sections" aria-label={label}>{items.map(item=><button type="button" key={item.id} aria-pressed={value===item.id} onClick={()=>onChange(item.id)}>{item.label}</button>)}</nav>
}
