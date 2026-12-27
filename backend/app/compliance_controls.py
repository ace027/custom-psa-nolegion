"""The 110 requirements of NIST SP 800-171 Revision 2, the set behind CMMC Level 2.

The wording is ours and short, so that a person can work through the list. The official text
decides: https://csrc.nist.gov/pubs/sp/800/171/r2/upd1/final. Revision 3 numbers its requirements
differently, so it would be a second list, not a change to this one.

CUI: controlled unclassified information, the government data that these requirements protect.
"""

FRAMEWORK = "nist-800-171-r2"
SOURCE_URL = "https://csrc.nist.gov/pubs/sp/800/171/r2/upd1/final"

FAMILIES: dict[str, tuple[str, ...]] = {
    "Access control": (
        "Only authorized users, their processes and authorized devices can use the systems",
        "Users can run only the kinds of transactions and functions they are allowed to",
        "The flow of CUI follows approved authorizations",
        "Duties are split between people, so that no one can do harm alone",
        "People and privileged accounts have only the access they need",
        "People use a non-privileged account for work that is not about security",
        "Non-privileged users can't run privileged functions, and use of those functions is logged",
        "Failed sign-in attempts are limited",
        "Privacy and security notices that match the CUI rules are shown",
        "Screens lock after inactivity and hide what was on them",
        "User sessions end on their own after a defined condition",
        "Remote access sessions are monitored and controlled",
        "Remote access sessions are protected with cryptography",
        "Remote access goes through managed access points",
        "Running privileged commands or reaching security information remotely needs authorization",
        "Wireless access is authorized before it is allowed",
        "Wireless access is protected with authentication and encryption",
        "The connection of mobile devices is controlled",
        "CUI on mobile devices is encrypted",
        "Connections to and use of external systems are verified and limited",
        "Use of our portable storage on external systems is limited",
        "What is posted or processed on public systems is controlled, so CUI does not get there",
    ),
    "Awareness and training": (
        "Managers, administrators and users know the security risks of their work and the rules",
        "People are trained for the security duties they have",
        "People are trained to notice and report signs of an insider threat",
    ),
    "Audit and accountability": (
        "Logs are made and kept, so that unauthorized activity can be found, studied and reported",
        "Each user's actions can be traced to that user",
        "The events that are logged are reviewed and updated",
        "Someone is alerted when logging fails",
        "Log review, analysis and reporting are tied together to investigate suspicious activity",
        "Logs can be reduced and turned into reports when needed",
        "System clocks are synchronized with an authoritative time source",
        "Logs and logging tools are protected from unauthorized access, change and deletion",
        "Only a few privileged users can manage logging",
    ),
    "Configuration management": (
        "Baseline configurations and inventories of hardware, software, firmware and documents "
        "exist "
        "and are kept up to date",
        "Security settings are set and enforced on the products in use",
        "Changes to systems are tracked, reviewed, approved or refused, and logged",
        "The security effect of a change is studied before it is made",
        "Physical and logical access for making changes is defined, documented, approved and "
        "enforced",
        "Systems offer only the capabilities that are needed",
        "Programs, functions, ports, protocols and services that are not needed are restricted, "
        "disabled or prevented",
        "Unauthorized software is blocked, or only authorized software can run",
        "Software that users install is controlled and monitored",
    ),
    "Identification and authentication": (
        "Users, processes acting for users, and devices are identified",
        "Those identities are authenticated before they get access",
        "Multifactor authentication is used for local and network access to privileged "
        "accounts, and "
        "for network access to other accounts",
        "Network sign-in to all accounts resists replay attacks",
        "Identifiers are not reused for a defined period",
        "Identifiers are disabled after a defined period of inactivity",
        "New passwords must be complex enough and differ enough from the old one",
        "Old passwords can't be reused for a set number of generations",
        "A temporary password must be changed at once to a permanent one",
        "Passwords are stored and sent only with cryptographic protection",
        "Sign-in screens do not show what is typed as a password",
    ),
    "Incident response": (
        "Incidents can be handled: preparation, detection, analysis, containment, recovery and "
        "user "
        "response",
        "Incidents are tracked, documented and reported to the right people inside and outside",
        "The ability to respond to incidents is tested",
    ),
    "Maintenance": (
        "Systems are maintained",
        "The tools, techniques and people used for maintenance are controlled",
        "CUI is removed from equipment that leaves for maintenance",
        "Media with diagnostic and test programs is checked for malicious code before use",
        "Remote maintenance over external networks needs multifactor authentication, and the "
        "session "
        "is ended when the work is done",
        "Maintenance people without the required access are supervised",
    ),
    "Media protection": (
        "Paper and digital media with CUI is physically controlled and stored securely",
        "Only authorized users can get to CUI on media",
        "Media with CUI is wiped or destroyed before disposal or reuse",
        "Media is marked with the CUI markings and distribution limits it needs",
        "Media with CUI is controlled and accounted for during transport outside controlled areas",
        "CUI on digital media is encrypted during transport, unless it is physically protected",
        "Use of removable media is controlled",
        "Portable storage without a known owner is not allowed",
        "CUI in backups is kept confidential where it is stored",
    ),
    "Personnel security": (
        "People are screened before they get access to systems with CUI",
        "CUI and its systems stay protected when people leave or change jobs",
    ),
    "Physical protection": (
        "Only authorized people can physically reach systems, equipment and work areas",
        "The building and its support infrastructure are protected and monitored",
        "Visitors are escorted and their activity is monitored",
        "Logs of physical access are kept",
        "Keys, badges and other physical access devices are controlled and managed",
        "CUI is protected at other work sites, such as homes",
    ),
    "Risk assessment": (
        "The risk of running the systems and handling CUI is assessed periodically",
        "Systems are scanned for vulnerabilities periodically, and when new ones become known",
        "Vulnerabilities are fixed according to their risk",
    ),
    "Security assessment": (
        "Security controls are assessed periodically to see if they work",
        "There are plans of action to fix shortcomings, and they are carried out",
        "Security controls are monitored continuously",
        "System security plans are written and updated periodically",
    ),
    "System and communications protection": (
        "Communications are monitored, controlled and protected at the outer edge and at key inner "
        "boundaries",
        "Systems are designed, built and engineered with security in mind",
        "User functions are separated from system management functions",
        "Information does not leak through shared system resources",
        "Parts that the public can reach are on a subnetwork apart from the internal network",
        "Network traffic is denied by default and allowed by exception",
        "Remote devices can't use another external connection while connected to our systems "
        "(split "
        "tunneling)",
        "CUI is protected with cryptography while it is sent, unless it is physically protected",
        "Network connections end with the session or after a defined period of inactivity",
        "Cryptographic keys are established and managed",
        "Cryptography that protects CUI is FIPS-validated",
        "Cameras, microphones and other meeting devices can't be turned on remotely, and show when "
        "they are in use",
        "Mobile code, such as scripts and macros, is controlled and monitored",
        "Internet telephony is controlled and monitored",
        "Communication sessions are protected against forgery",
        "Stored CUI is kept confidential",
    ),
    "System and information integrity": (
        "System flaws are found, reported and fixed in time",
        "There is protection against malicious code in the right places",
        "Security alerts and advisories are followed, and acted on",
        "Protection against malicious code is updated when new releases come out",
        "Systems are scanned periodically, and files from outside are scanned as they are "
        "downloaded, opened or run",
        "Systems and their inbound and outbound traffic are monitored for attacks and signs of "
        "them",
        "Unauthorized use of the systems is noticed",
    ),
}

CONTROLS: dict[str, tuple[str, str]] = {
    f"3.{f}.{n}": (family, text)
    for f, (family, texts) in enumerate(FAMILIES.items(), 1)
    for n, text in enumerate(texts, 1)
}

# Device checks that say something about a requirement. None of them settles one: they look at
# some settings of some devices, and a person decides.
HINTS: dict[str, tuple[str, ...]] = {
    "3.1.5": ("administrators",),
    "3.1.7": ("uac",),
    "3.1.12": ("remote_desktop",),
    "3.1.19": ("encryption",),
    "3.4.1": ("unmanaged", "silent"),
    "3.4.2": ("firewall", "uac", "smb1", "secure_boot"),
    "3.4.7": ("smb1",),
    "3.11.2": ("software", "updates"),
    "3.11.3": ("software", "updates", "os"),
    "3.13.1": ("firewall",),
    "3.13.16": ("encryption",),
    "3.14.1": ("updates", "os", "software"),
    "3.14.2": ("antivirus",),
    "3.14.4": ("antivirus",),
}
