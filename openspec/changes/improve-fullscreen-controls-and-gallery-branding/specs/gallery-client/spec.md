# Gallery identity

## ADDED Requirements

### Requirement: Gallery identity and publisher credit

The gallery SHALL use one two-tone mark depicting fingers holding a film negative beside the S3 Photo Gallery title, as its favicon and as its installed application icon. Beneath the title the gallery SHALL present the publisher icon at one em square beside “industrial curiosity” as a single link.

The welcome screen SHALL show the same mark and publisher link with the prefix “powered by” on desktop and mobile.

#### Scenario: Opening the library chooser

- **WHEN** a user opens “Your photo libraries” on a wide or narrow screen
- **THEN** the gallery mark replaces the stacked photos above the heading and the introduction is followed by “powered by”, the one-em publisher icon and the linked name “industrial curiosity”
- **AND** the masthead credit retains its original wording without the prefix

#### Scenario: Following the credit

- **WHEN** a user activates the publisher icon or its text in either location
- **THEN** https://industrialcuriosity.com/ opens in a new tab without a referrer, opener or library information and the gallery stays open

#### Scenario: Self-hosted and offline use

- **WHEN** a user loads the self-hosted gallery, switches libraries or reopens the installed shell offline
- **THEN** both images come from the versioned gallery shell without a publisher request

#### Scenario: Interrupted branding update

- **WHEN** a new release cannot cache the publisher icon
- **THEN** the previous complete shell remains available offline until a retry installs the complete release
