<script setup lang="ts">
import {computed} from 'vue';
// https://clickhouse.com/favicon.ico
import clickhouse from './database-logos/clickhouse.ico?url';
// https://www.dameng.com/static/cn/images/favicon.ico
import dameng from './database-logos/dameng.png?url';
// https://www.h2database.com/html/images/h2-logo-2.png
import h2 from './database-logos/h2.png?url';
// https://www.kingbase.com.cn/static/cn/img/favicon.ico
import kingbase from './database-logos/kingbase.ico?url';
// https://mariadb.org/wp-content/uploads/2026/11/cropped-mariaDB_icon-192x192.png
import mariadb from './database-logos/mariadb.png?url';
// https://cdn-dynmedia-1.microsoft.com/is/content/microsoftcorp/1065066-Icon-SQLServer-16x16?resMode=sharp2&op_usm=1.5,0.65,15,0&wid=32&hei=32&qlt=100&fit=constrain
import microsoftsqlserver from './database-logos/microsoftsqlserver.svg?url';
// https://www.mysql.com/favicon-48x48.png
import mysql from './database-logos/mysql.png?url';
// https://www.oracle.com/favicon.ico
import oracle from './database-logos/oracle.ico?url';
// https://www.postgresql.org/media/img/about/press/elephant.png
import postgresql from './database-logos/postgresql.png?url';
const logos: Record<string,string> = { clickhouse, dameng, h2, kingbase, mariadb, microsoftsqlserver, mysql, oracle, postgresql };
// Simple Icons (CC0)，从项目现有 @iconify-json/simple-icons 提取，离线可用。
const paths:Record<string,string>={
  "sqlite": "M21.678.521c-1.032-.92-2.28-.55-3.513.544a9 9 0 0 0-.547.535c-2.109 2.237-4.066 6.38-4.674 9.544c.237.48.422 1.093.544 1.561a13 13 0 0 1 .164.703s-.019-.071-.096-.296l-.05-.146l-.033-.08c-.138-.32-.518-.995-.686-1.289c-.143.423-.27.818-.376 1.176c.484.884.778 2.4.778 2.4s-.025-.099-.147-.442c-.107-.303-.644-1.244-.772-1.464c-.217.804-.304 1.346-.226 1.478c.152.256.296.698.422 1.186c.286 1.1.485 2.44.485 2.44l.017.224a22 22 0 0 0 .056 2.748c.095 1.146.273 2.13.5 2.657l.155-.084c-.334-1.038-.47-2.399-.41-3.967c.09-2.398.642-5.29 1.661-8.304c1.723-4.55 4.113-8.201 6.3-9.945c-1.993 1.8-4.692 7.63-5.5 9.788c-.904 2.416-1.545 4.684-1.931 6.857c.666-2.037 2.821-2.912 2.821-2.912s1.057-1.304 2.292-3.166c-.74.169-1.955.458-2.362.629c-.6.251-.762.337-.762.337s1.945-1.184 3.613-1.72C21.695 7.9 24.195 2.767 21.678.521m-18.573.543A1.84 1.84 0 0 0 1.27 2.9v16.608a1.84 1.84 0 0 0 1.835 1.834h9.418a23 23 0 0 1-.052-2.707c-.006-.062-.011-.141-.016-.2a27 27 0 0 0-.473-2.378c-.121-.47-.275-.898-.369-1.057c-.116-.197-.098-.31-.097-.432c0-.12.015-.245.037-.386a10 10 0 0 1 .234-1.045l.217-.028c-.017-.035-.014-.065-.031-.097l-.041-.381a33 33 0 0 1 .382-1.194l.2-.019c-.008-.016-.01-.038-.018-.053l-.043-.316c.63-3.28 2.587-7.443 4.8-9.791c.066-.069.133-.128.198-.194Z",
  "redis": "M22.71 13.145c-1.66 2.092-3.452 4.483-7.038 4.483c-3.203 0-4.397-2.825-4.48-5.12c.701 1.484 2.073 2.685 4.214 2.63c4.117-.133 6.94-3.852 6.94-7.239c0-4.05-3.022-6.972-8.268-6.972c-3.752 0-8.4 1.428-11.455 3.685C2.59 6.937 3.885 9.958 4.35 9.626c2.648-1.904 4.748-3.13 6.784-3.744C8.12 9.244.886 17.05 0 18.425c.1 1.261 1.66 4.648 2.424 4.648c.232 0 .431-.133.664-.365a101 101 0 0 0 5.54-6.765c.222 3.104 1.748 6.898 6.014 6.898c3.819 0 7.604-2.756 9.33-8.965c.2-.764-.73-1.361-1.261-.73zm-4.349-5.013c0 1.959-1.926 2.922-3.685 2.922a4.45 4.45 0 0 1-2.235-.568c1.051-1.592 2.092-3.225 3.21-4.973c1.972.334 2.71 1.43 2.71 2.619",
  "mongodb": "M17.193 9.555c-1.264-5.58-4.252-7.414-4.573-8.115c-.28-.394-.53-.954-.735-1.44c-.036.495-.055.685-.523 1.184c-.723.566-4.438 3.682-4.74 10.02c-.282 5.912 4.27 9.435 4.888 9.884l.07.05A74 74 0 0 1 11.91 24h.481a29 29 0 0 1 .51-3.07c.417-.296.604-.463.85-.693a11.34 11.34 0 0 0 3.639-8.464c.01-.814-.103-1.662-.197-2.218m-5.336 8.195s0-8.291.275-8.29c.213 0 .49 10.695.49 10.695c-.381-.045-.765-1.76-.765-2.405",
  "duckdb": "M12 0C5.363 0 0 5.363 0 12s5.363 12 12 12s12-5.363 12-12S18.637 0 12 0M9.502 7.03a4.974 4.974 0 0 1 4.97 4.97a4.974 4.974 0 0 1-4.97 4.97A4.974 4.974 0 0 1 4.532 12a4.974 4.974 0 0 1 4.97-4.97m6.563 3.183h2.351c.98 0 1.787.782 1.787 1.762s-.807 1.789-1.787 1.789h-2.351z"
};
const props=defineProps<{type?:string|null}>();
const key=computed(()=>{
  const value=props.type?.toLowerCase().split('-')[0]?.replace(/[^a-z0-9]/g,'')??'';
  if(['postgres','pgsql'].includes(value))return 'postgresql';
  if(['sqlserver','mssql'].includes(value))return 'microsoftsqlserver';
  return value;
});
</script>
<template>
  <img v-if="Object.hasOwn(logos,key)" :src="logos[key]" :data-database="key" alt="" class="database-logo" />
  <svg v-else-if="Object.hasOwn(paths,key)" :data-database="key" aria-hidden="true" viewBox="0 0 24 24" class="database-logo" fill="currentColor"><path :d="paths[key]"/></svg>
  <svg v-else data-database="generic" class="database-logo" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0"/>
  </svg>
</template>
<style scoped>
.database-logo { display:inline-block; flex:none; width:1.375rem; height:1.375rem; object-fit:contain; vertical-align:middle; color:hsl(var(--foreground)); }
:global(.dark) img.database-logo { background:white; border-radius:0.25rem; }
</style>
