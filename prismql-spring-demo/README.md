# PrismQL Trading Spring Demo

A Spring Boot trading-blotter demo that uses the PrismQL Java parser for server-side validation and
query mapping. The Angular frontend uses `@prismql/angular` for autocomplete, syntax highlighting,
date selection, help, themes, and preset controls.

## Features

- Server-backed field metadata loaded through `/api/fields`
- Dynamic field and value suggestions
- Server-side parsing and validation using `prismql_parser`
- Mapped query and JPQL output
- Trading blotter search with symbol, side, status, quantity, price, exchange, strategy, date, and account filters
- Preset create, edit, delete, default, and sharing REST hooks
- Dummy users: Alice Morgan, Bob Chen, and Charlie Davis
- Shared presets visible to every user
- Private presets visible only to their creator
- Server ownership enforcement: only a preset creator can share, edit, or delete it
- Light, dark, and emerald themes
- Preset placement, custom help, custom buttons, date picker presets, and long-query support

## Run the Spring API

Build the parser library first:

```powershell
cd ..\prismql_parser
mvn package
```

Run the Spring demo:

```powershell
cd ..\prismql-spring-demo
mvn spring-boot:run
```

The application starts at `http://localhost:8080`.

H2 console: `http://localhost:8080/h2-console`

## Run the Angular frontend

For a separate development server:

```powershell
cd frontend
npm install
npm start
```

Angular starts at `http://localhost:4200` and proxies `/api` to Spring on port 8080.

To build the Angular frontend into Spring static resources:

```powershell
cd frontend
npm run build
cd ..
mvn spring-boot:run
```

Then open `http://localhost:8080`.

## GitHub Actions deployment to Azure App Service

The repository includes [prismql-spring-demo.yml](../.github/workflows/prismql-spring-demo.yml).
The workflow:

1. Builds and packs `@prismql/angular`.
2. Builds the Angular trading frontend into Spring static resources.
3. Installs and packages `prismql_parser`.
4. Packages the Spring Boot executable JAR.
5. Deploys the JAR to Azure App Service.

Configure these GitHub repository secrets before the first deployment:

| Secret | Description |
| --- | --- |
| `AZURE_WEBAPP_PUBLISH_PROFILE` | Download the publish profile from the Azure App Service deployment-center page. |

Set the workflow `AZURE_WEBAPP_NAME` environment variable to the Azure App Service name. The default is
`prismql-spring-demo`. Azure App Service must be configured for Java 17 and expose port `8080` or use
the workflow's `${PORT:8080}` application setting.

## REST API

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/users` | Lists dummy users |
| `GET` | `/api/fields` | Returns Angular field metadata |
| `GET` | `/api/suggestions/{fieldKey}?q=` | Returns value suggestions |
| `POST` | `/api/validate` | Validates and maps a PrismQL query |
| `POST` | `/api/trades/search` | Validates and executes a trading search |
| `GET` | `/api/presets` | Lists private presets and shared presets for `X-User-Id` |
| `POST` | `/api/presets` | Creates a preset |
| `PUT` | `/api/presets/{id}` | Edits a preset owned by the current user |
| `DELETE` | `/api/presets/{id}` | Deletes a preset owned by the current user |
| `POST` | `/api/presets/{id}/default` | Applies a visible preset as default |

The demo identifies the current dummy user with the `X-User-Id` request header:
`alice`, `bob`, or `charlie`.

## Ownership rules

- A private preset is visible only to its creator.
- A shared preset is visible to every dummy user.
- The `removable` response flag is `true` only for the current user's presets.
- Edit, delete, and sharing changes require the current user to match `ownerId`.
- Shared presets created by Alice or Bob can be applied by any user, but cannot be edited or deleted
  by another user.
