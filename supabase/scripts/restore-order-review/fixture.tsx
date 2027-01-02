export const useRouter=()=>({refresh(){}});
export const useSearchParams=()=>new URLSearchParams();
export default function Link({href,children}:{href:string;children:React.ReactNode}){return <a href={href}>{children}</a>}
export const MarketSubNav=()=>null, MarketFilters=MarketSubNav, StoryRail=MarketSubNav, ShoeStory=MarketSubNav, MarketHelp=MarketSubNav, PostSheet=MarketSubNav, CollectorCard=MarketSubNav;
