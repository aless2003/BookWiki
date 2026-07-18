import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
    Box, 
    Card, 
    CardContent, 
    CardMedia, 
    Typography, 
    Button, 
    TextField, 
    Fab, 
    IconButton, 
    Drawer, 
    List, 
    ListItem, 
    ListItemButton, 
    ListItemIcon, 
    ListItemText, 
    Divider,
    MenuItem,
    ThemeProvider,
    CssBaseline,
    Paper,
    InputAdornment,
    Toolbar,
    Stack,
    Chip,
    Autocomplete,
    CircularProgress,
    AppBar,
    Grid,
    Switch,
    FormControlLabel,
    Tooltip,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogContentText,
    DialogActions,
    Slider,
    Alert
} from '@mui/material';
import { 
    Person as PersonIcon, 
    Place as PlaceIcon, 
    LocalMall as ItemIcon, 
    MenuBook as LoreIcon, 
    Add as AddIcon, 
    ArrowBack as ArrowBackIcon, 
    Delete as DeleteIcon, 
    Save as SaveIcon, 
    CloudUpload as CloudUploadIcon,
    Pets as SpeciesIcon,
    AccountTree as AccountTreeIcon,
    Link as LinkIcon,
    LinkOff as LinkOffIcon
} from '@mui/icons-material';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useToast } from '../utils/toast';
import { WindowService } from '../utils/WindowService';
import RichTextEditor from '../components/RichTextEditor';
import { darkTheme } from '../theme';
import { resolveShortcodes } from '../constants/media';
import { fetchSpeciesFlow, createSpeciesLink, deleteSpeciesLink, updateSpeciesLink } from '../utils/speciesApi';
import type { SpeciesFlow } from '../utils/speciesApi';
import { fetchLocationFlow, createLocationLink, deleteLocationLink, updateLocationLink } from '../utils/locationApi';
import type { LocationFlow } from '../utils/locationApi';

const drawerWidth = 240;

const categories = [
    { name: 'Characters', icon: <PersonIcon />, endpoint: 'characters' },
    { name: 'Locations', icon: <PlaceIcon />, endpoint: 'locations' },
    { name: 'Species & Nature', icon: <SpeciesIcon />, endpoint: 'species' },
    { name: 'Items', icon: <ItemIcon />, endpoint: 'items' },
    { name: 'Lore', icon: <LoreIcon />, endpoint: 'lore' },
];

interface Section {
    id?: number;
    title: string;
    content: string;
    isInheritable?: boolean;
    inheritedFromSectionId?: number;
}

interface Character {
    id?: number;
    name: string;
    pictureUrl: string;
    birthday: string;
    speciesId?: number;
    socialStatus: string;
    role: string;
    traits: string[];
    appearance: string;
    description: string;
    customSections: Section[];
}

interface Species {
    id?: number;
    name: string;
    pictureUrl: string;
    category: 'SPECIES' | 'RACE' | 'FLORA' | 'FAUNA';
    parentId?: number;
    lifespan: string;
    averageSize: string;
    diet: string;
    description: string;
    habitatId?: number;
    customSections: Section[];
}

interface Location {
    id?: number;
    name: string;
    pictureUrl: string;
    parentId?: number;
    parentAreaPercentage?: number;
    forceOverpartition?: boolean;
    description: string;
    whereItIs: string;
    details: string;
    customSections: Section[];
}

interface Item {
    id?: number;
    name: string;
    pictureUrl: string;
    description: string;
    customSections: Section[];
}

interface Lore {
    id?: number;
    name: string;
    pictureUrl: string;
    categories: string[];
    description: string;
    customSections: Section[];
}

type WorldbuildingEntry = Character | Species | Location | Item | Lore;

const Worldbuilding: React.FC = () => {
    const { storyId } = useParams<{ storyId: string }>();
    const navigate = useNavigate();
    const location = useLocation();
    const { success, error } = useToast();
    const [activeCategory, setActiveCategory] = useState('Characters');
    
    // Lists
    const [characters, setCharacters] = useState<Character[]>([]);
    const [locations, setLocations] = useState<Location[]>([]);
    const [species, setSpecies] = useState<Species[]>([]);
    const [items, setItems] = useState<Item[]>([]);
    const [lore, setLore] = useState<Lore[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isDirty, setIsDirty] = useState(false);

    const fileInputRef = useRef<HTMLInputElement>(null);
    
    // Editor State
    const [isEditing, setIsEditing] = useState(false);
    const [editEntry, setEditEntry] = useState<WorldbuildingEntry | null>(null); 
    const [isUploading, setIsUploading] = useState(false);
    const [newTrait, setNewTrait] = useState('');

    // Species Flow state
    const [speciesFlow, setSpeciesFlow] = useState<SpeciesFlow | null>(null);
    const [isFlowLoading, setIsFlowLoading] = useState(false);
    const [newLink, setNewLink] = useState<{ targetId: number | '', label: string, bidirectional: boolean, isIncoming: boolean }>({
        targetId: '',
        label: '',
        bidirectional: false,
        isIncoming: false
    });

    // Location Flow state
    const [locationFlow, setLocationFlow] = useState<LocationFlow | null>(null);
    const [isLocFlowLoading, setIsLocFlowLoading] = useState(false);
    const [newLocLink, setNewLocLink] = useState<{ targetId: number | '', label: string, bidirectional: boolean, isIncoming: boolean }>({
        targetId: '',
        label: '',
        bidirectional: false,
        isIncoming: false
    });

    // Depropagation state
    const [depropagateDialog, setDepropagateDialog] = useState<{ open: boolean, sectionId: number | null }>({
        open: false,
        sectionId: null
    });

    const lastErrorShownTime = useRef<number>(0);

    // Visual Settings
    const [settings, setSettings] = useState({
        renderDeepLinkImages: localStorage.getItem('settings_renderDeepLinkImages') !== 'false'
    });

    useEffect(() => {
        const interval = setInterval(() => {
            const current = localStorage.getItem('settings_renderDeepLinkImages') !== 'false';
            if (current !== settings.renderDeepLinkImages) {
                setSettings({ renderDeepLinkImages: current });
            }
        }, 1000);
        return () => clearInterval(interval);
    }, [settings.renderDeepLinkImages]);

    const markDirty = useCallback((updater: any) => {
        setIsDirty(true);
        setEditEntry(updater);
    }, []);

    const handleDepropagate = async (mode: 'ALL' | 'UNEDITED' | 'NONE') => {
        if (!depropagateDialog.sectionId) return;
        
        if (mode !== 'NONE') {
            try {
                const res = await fetch(`http://localhost:3906/api/species/sections/${depropagateDialog.sectionId}/depropagate?mode=${mode}`, {
                    method: 'POST'
                });
                if (!res.ok) throw new Error('Depropagation failed');
                success(`Successfully removed inherited sections (${mode.toLowerCase()})`);
            } catch (err) {
                console.error(err);
                error('Failed to remove inherited sections');
            }
        }
        
        setDepropagateDialog({ open: false, sectionId: null });
    };

    const loadSpeciesFlow = useCallback(async (speciesId: number) => {
        setIsFlowLoading(true);
        try {
            const data = await fetchSpeciesFlow([speciesId]);
            setSpeciesFlow(data);
        } catch (err) {
            console.error('Failed to load species flow', err);
            error('Failed to load related species');
        } finally {
            setIsFlowLoading(false);
        }
    }, [error]);

    const loadLocationFlow = useCallback(async (locationId: number) => {
        setIsLocFlowLoading(true);
        try {
            const data = await fetchLocationFlow([locationId]);
            setLocationFlow(data);
        } catch (err) {
            console.error('Failed to load location flow', err);
            error('Failed to load related locations');
        } finally {
            setIsLocFlowLoading(false);
        }
    }, [error]);

    const fetchData = useCallback(() => {
        if (!storyId) return;
        const cat = categories.find(c => c.name === activeCategory);
        if (!cat) return;

        setIsLoading(true);
        fetch(`http://localhost:3906/api/stories/${storyId}/${cat.endpoint}`)
            .then(res => res.json())
            .then(data => {
                if (activeCategory === 'Characters') setCharacters(data);
                if (activeCategory === 'Locations') setLocations(data);
                if (activeCategory === 'Species & Nature') setSpecies(data);
                if (activeCategory === 'Items') setItems(data);
                if (activeCategory === 'Lore') setLore(data);
                setIsLoading(false);
            })
            .catch(err => {
                console.error(err);
                setIsLoading(false);
            });
    }, [storyId, activeCategory]);

    useEffect(() => {
        if (!storyId) {
             navigate('/stories');
             return;
        }
        fetchData();
    }, [storyId, activeCategory, navigate, fetchData]);

    const handleEditStart = useCallback((entry: WorldbuildingEntry) => {
        setIsDirty(false);
        if (activeCategory === 'Characters') {
            const char = entry as Character;
            setEditEntry({ ...char, traits: char.traits || [] });
        } else if (activeCategory === 'Lore') {
            const loreEntry = entry as Lore;
            setEditEntry({ ...loreEntry, categories: loreEntry.categories || [] });
        } else if (activeCategory === 'Species & Nature') {
            const spec = entry as Species;
            setEditEntry({ 
                ...spec, 
                category: spec.category || 'SPECIES',
                lifespan: spec.lifespan || '',
                averageSize: spec.averageSize || '',
                diet: spec.diet || ''
            });
            if (spec.id) {
                loadSpeciesFlow(spec.id);
            } else {
                setSpeciesFlow(null);
            }
        } else if (activeCategory === 'Locations') {
            const loc = entry as Location;
            setEditEntry({ ...loc });
            if (loc.id) {
                loadLocationFlow(loc.id);
            } else {
                setLocationFlow(null);
            }
        } else {
            setEditEntry({ ...entry });
        }
        setIsEditing(true);
    }, [activeCategory, loadSpeciesFlow, loadLocationFlow]);

    const handleCreateLink = async () => {
        if (!editEntry || !editEntry.id || newLink.targetId === '') return;
        
        try {
            await createSpeciesLink({
                sourceSpeciesId: newLink.isIncoming ? (newLink.targetId as number) : editEntry.id,
                targetSpeciesId: newLink.isIncoming ? editEntry.id : (newLink.targetId as number),
                label: newLink.label,
                isBidirectional: newLink.bidirectional
            });
            success('Link added');
            setNewLink({ targetId: '', label: '', bidirectional: false, isIncoming: false });
            loadSpeciesFlow(editEntry.id);
        } catch (err) {
            console.error('Failed to create link', err);
            error('Failed to add related species');
        }
    };

    const handleDeleteLink = async (linkId: number) => {
        if (!editEntry || !editEntry.id) return;
        if (!confirm('Are you sure you want to remove this relationship?')) return;

        try {
            await deleteSpeciesLink(linkId);
            success('Link removed');
            loadSpeciesFlow(editEntry.id);
        } catch (err) {
            console.error('Failed to delete link', err);
            error('Failed to remove relationship');
        }
    };

    const handleToggleLinkDirection = async (edge: any) => {
        if (!editEntry || !editEntry.id) return;
        
        let sourceId = edge.sourceSpeciesId;
        let targetId = edge.targetSpeciesId;
        let isBidirectional = edge.isBidirectional;
        
        const currentIsSource = sourceId === editEntry.id;
        
        if (isBidirectional) {
            sourceId = editEntry.id;
            targetId = edge.sourceSpeciesId === editEntry.id ? edge.targetSpeciesId : edge.sourceSpeciesId;
            isBidirectional = false;
        } else if (currentIsSource) {
            sourceId = edge.targetSpeciesId;
            targetId = editEntry.id;
            isBidirectional = false;
        } else {
            isBidirectional = true;
        }
        
        try {
            await updateSpeciesLink(edge.id!, {
                id: edge.id,
                sourceSpeciesId: sourceId,
                targetSpeciesId: targetId,
                label: edge.label,
                isBidirectional: isBidirectional
            });
            success('Relationship direction updated');
            loadSpeciesFlow(editEntry.id);
        } catch (err) {
            console.error('Failed to toggle relationship direction', err);
            error('Failed to update relationship direction');
        }
    };

    const handleCreateLocLink = async () => {
        if (!editEntry || !editEntry.id || newLocLink.targetId === '') return;
        
        try {
            await createLocationLink({
                sourceLocationId: newLocLink.isIncoming ? (newLocLink.targetId as number) : editEntry.id,
                targetLocationId: newLocLink.isIncoming ? editEntry.id : (newLocLink.targetId as number),
                label: newLocLink.label,
                isBidirectional: newLocLink.bidirectional
            });
            success('Link added');
            setNewLocLink({ targetId: '', label: '', bidirectional: false, isIncoming: false });
            loadLocationFlow(editEntry.id);
        } catch (err) {
            console.error('Failed to create link', err);
            error('Failed to add related locations');
        }
    };

    const handleDeleteLocLink = async (linkId: number) => {
        if (!editEntry || !editEntry.id) return;
        if (!confirm('Are you sure you want to remove this relationship?')) return;

        try {
            await deleteLocationLink(linkId);
            success('Link removed');
            loadLocationFlow(editEntry.id);
        } catch (err) {
            console.error('Failed to delete link', err);
            error('Failed to remove relationship');
        }
    };

    const handleToggleLocLinkDirection = async (edge: any) => {
        if (!editEntry || !editEntry.id) return;
        
        let sourceId = edge.sourceLocationId;
        let targetId = edge.targetLocationId;
        let isBidirectional = edge.isBidirectional;
        
        const currentIsSource = sourceId === editEntry.id;
        
        if (isBidirectional) {
            sourceId = editEntry.id;
            targetId = edge.sourceLocationId === editEntry.id ? edge.targetLocationId : edge.sourceLocationId;
            isBidirectional = false;
        } else if (currentIsSource) {
            sourceId = edge.targetLocationId;
            targetId = editEntry.id;
            isBidirectional = false;
        } else {
            isBidirectional = true;
        }
        
        try {
            await updateLocationLink(edge.id!, {
                id: edge.id,
                sourceLocationId: sourceId,
                targetLocationId: targetId,
                label: edge.label,
                isBidirectional: isBidirectional
            });
            success('Relationship direction updated');
            loadLocationFlow(editEntry.id);
        } catch (err) {
            console.error('Failed to toggle relationship direction', err);
            error('Failed to update relationship direction');
        }
    };

    // Separate useEffect for Deep Linking to handle state race conditions
    useEffect(() => {
        const searchParams = new URLSearchParams(location.search);
        const categoryParam = searchParams.get('category');
        const idParam = searchParams.get('id');

        if (!categoryParam || !idParam) return;

        console.log(`Deep Link detected: Category=${categoryParam}, ID=${idParam}. ActiveCategory=${activeCategory}`);

        // 1. Switch category if needed
        if (categories.some(c => c.name === categoryParam) && activeCategory !== categoryParam) {
            console.log(`Switching category to: ${categoryParam}`);
            setActiveCategory(categoryParam);
            return;
        }

        // 2. Once category matches, find the entry in the populated list
        if (activeCategory === categoryParam) {
            let list: any[] = [];
            if (activeCategory === 'Characters') list = characters;
            else if (activeCategory === 'Locations') list = locations;
            else if (activeCategory === 'Species & Nature') list = species;
            else if (activeCategory === 'Items') list = items;
            else if (activeCategory === 'Lore') list = lore;
            
            console.log(`Searching for ID ${idParam} in ${activeCategory} list (length: ${list.length})`);
            
            if (list.length > 0) {
                const id = parseInt(idParam);
                const entry = list.find(e => e.id === id);
                if (entry) {
                    console.log(`Found entry! Opening editor...`);
                    handleEditStart(entry);
                    const isPopup = searchParams.get('popup') === 'true';
                    navigate(`${location.pathname}${isPopup ? '?popup=true' : ''}`, { replace: true });
                } else {
                    console.warn(`Entry with ID ${id} not found in ${activeCategory} list.`);
                }
            }
        }
    }, [location.search, activeCategory, characters, locations, species, items, lore, navigate, handleEditStart, location.pathname]);

    const handleCreateNew = () => {
        setIsDirty(false);
        if (activeCategory === 'Characters') {
            setEditEntry({
                name: '',
                pictureUrl: '',
                birthday: '',
                socialStatus: '',
                role: '',
                traits: [],
                appearance: '',
                description: '',
                customSections: []
            });
        } else if (activeCategory === 'Locations') {
            setEditEntry({
                name: '',
                pictureUrl: '',
                parentId: undefined,
                parentAreaPercentage: 0,
                forceOverpartition: false,
                description: '',
                whereItIs: '',
                details: '',
                customSections: []
            });
        } else if (activeCategory === 'Species & Nature') {
            setEditEntry({
                name: '',
                pictureUrl: '',
                category: 'SPECIES',
                parentId: undefined,
                lifespan: '',
                averageSize: '',
                diet: '',
                description: '',
                habitatId: undefined,
                customSections: []
            });
        } else if (activeCategory === 'Items') {
            setEditEntry({
                name: '',
                pictureUrl: '',
                description: '',
                customSections: []
            });
        } else if (activeCategory === 'Lore') {
            setEditEntry({
                name: '',
                pictureUrl: '',
                categories: [],
                description: '',
                customSections: []
            });
        }
        setIsEditing(true);
    };

    const isSaving = useRef(false);
    const lastSaveTime = useRef(0);
    const editEntryRef = useRef<WorldbuildingEntry | null>(null);
    const activeCategoryRef = useRef(activeCategory);

    useEffect(() => {
        editEntryRef.current = editEntry;
        activeCategoryRef.current = activeCategory;
    }, [editEntry, activeCategory]);

    const handleSave = useCallback(() => {
        const currentEditEntry = editEntryRef.current;
        const currentActiveCategory = activeCategoryRef.current;

        const now = Date.now();
        if (!currentEditEntry || !storyId || isSaving.current || (now - lastSaveTime.current < 1000)) {
            return;
        }

        isSaving.current = true;
        const cat = categories.find(c => c.name === currentActiveCategory);
        if (!cat) return;

        const method = currentEditEntry.id ? 'PUT' : 'POST';
        const url = currentEditEntry.id 
            ? `http://localhost:3906/api/${cat.endpoint}/${currentEditEntry.id}`
            : `http://localhost:3906/api/stories/${storyId}/${cat.endpoint}`;

        fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(currentEditEntry)
        })
        .then(res => {
            if (!res.ok) throw new Error('Save failed');
            return res.json();
        })
        .then(() => {
            success('Saved successfully');
            setIsDirty(false);
            lastSaveTime.current = Date.now();
            fetchData();
            setIsEditing(false);
            setEditEntry(null);
        })
        .catch(err => {
            console.error(err);
            error('Failed to save');
        })
        .finally(() => {
            isSaving.current = false;
        });
    }, [storyId, fetchData, success, error]);

    // Optimize CTRL+S listener with a Ref to avoid constant re-binding
    const saveRef = useRef(handleSave);
    useEffect(() => { saveRef.current = handleSave; }, [handleSave]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                if (isEditing) {
                    e.preventDefault();
                    saveRef.current();
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isEditing]);

    const handleDelete = (id: number) => {
        if (!confirm(`Are you sure you want to delete this ${activeCategory.slice(0, -1)}?`)) return;
        const cat = categories.find(c => c.name === activeCategory);
        if (!cat) return;

        fetch(`http://localhost:3906/api/${cat.endpoint}/${id}`, { method: 'DELETE' })
            .then(res => {
                if (!res.ok) throw new Error('Delete failed');
                success('Deleted successfully');
                fetchData();
                setIsEditing(false);
                setEditEntry(null);
            })
            .catch(err => {
                console.error(err);
                error('Failed to delete');
            });
    };

    const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setIsUploading(true);
        const formData = new FormData();
        formData.append('file', file);

        fetch('http://localhost:3906/api/upload', {
            method: 'POST',
            body: formData,
        })
        .then(res => {
            if (!res.ok) throw new Error('Upload failed');
            return res.json();
        })
        .then(data => {
            if (data.id && editEntry) {
                markDirty((prev: any) => ({ ...prev, pictureUrl: `#{image:${data.id}}` }));
                success('Image uploaded');
            }
        })
        .catch(err => {
            console.error('Upload failed', err);
            error('Failed to upload image');
        })
        .finally(() => setIsUploading(false));
    };

    const addTrait = () => {
        if (!newTrait.trim() || !editEntry) return;
        markDirty({
            ...editEntry,
            traits: [...((editEntry as Character).traits || []), newTrait.trim()]
        });
        setNewTrait('');
    };

    const removeTrait = (index: number) => {
        if (!editEntry) return;
        const newTraits = [...((editEntry as Character).traits || [])];
        newTraits.splice(index, 1);
        markDirty({ ...editEntry, traits: newTraits });
    };

    const updateSection = (index: number, field: keyof Section, value: any) => {
        if (!editEntry) return;
        const newSections = [...editEntry.customSections];
        newSections[index] = { ...newSections[index], [field]: value };
        markDirty({ ...editEntry, customSections: newSections });
    };

    const addSection = () => {
        if (!editEntry) return;
        markDirty({
            ...editEntry,
            customSections: [...editEntry.customSections, { title: 'New Section', content: '' }]
        });
    };

    const removeSection = (index: number) => {
        if (!editEntry) return;
        const newSections = [...editEntry.customSections];
        newSections.splice(index, 1);
        markDirty({ ...editEntry, customSections: newSections });
    };

    useEffect(() => {
        // This used to set isDirty to true automatically on any entry load.
        // We now rely on markDirty wrapper for user-initiated changes.
    }, [editEntry, isEditing]);

    // Unsaved changes warning
    useEffect(() => {
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            if (isDirty) {
                e.preventDefault();
                e.returnValue = '';
            }
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isDirty]);

    const onSearchChange = (_event: React.SyntheticEvent, value: WorldbuildingEntry | null) => {
        if (value) {
            handleEditStart(value);
        }
    };

    const handleMentionClick = (id: number, type: string, isMiddleClick?: boolean) => {
        const typeMap: Record<string, string> = {
            'character': 'Characters',
            'item': 'Items',
            'location': 'Locations',
            'lore': 'Lore',
            'species': 'Species & Nature'
        };
        const category = typeMap[type] || 'Characters';
        
        if (isMiddleClick) {
            WindowService.openWindow(`/world/${storyId}?category=${encodeURIComponent(category)}&id=${id}&popup=true`, `entry_${id}`, `BookWiki`);
            return;
        }

        if (activeCategory === category) {
            const list = category === 'Characters' ? characters :
                         category === 'Locations' ? locations :
                         category === 'Species & Nature' ? species :
                         category === 'Items' ? items :
                         category === 'Lore' ? lore : [];
            const entry = list.find(e => e.id === id);
            if (entry) handleEditStart(entry as WorldbuildingEntry);
        } else {
            setActiveCategory(category);
            // The useEffect will handle opening the entry after category switch and fetch
            const isPopup = new URLSearchParams(location.search).get('popup') === 'true';
            const popupParam = isPopup ? `&popup=true` : '';
            navigate(`${location.pathname}?category=${encodeURIComponent(category)}&id=${id}${popupParam}`, { replace: true });
        }
    };

    const renderList = () => {
        let list: WorldbuildingEntry[] = [];
        if (activeCategory === 'Characters') list = characters;
        if (activeCategory === 'Locations') list = locations;
        if (activeCategory === 'Species & Nature') list = species;
        if (activeCategory === 'Items') list = items;
        if (activeCategory === 'Lore') list = lore;

        return (
            <Grid container spacing={3}>
                {list.map((entry) => (
                    <Grid size={{ xs: 12, sm: 6, md: 4 }} key={entry.id}>
                        <Card 
                            sx={{ 
                                height: '100%', 
                                cursor: 'pointer',
                                transition: '0.3s',
                                '&:hover': { transform: 'translateY(-4px)', boxShadow: 6 }
                            }}
                            onClick={() => handleEditStart(entry)}
                            onMouseDown={(e) => {
                                if (e.button === 1) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    WindowService.openWindow(`/world/${storyId}?category=${encodeURIComponent(activeCategory)}&id=${entry.id}&popup=true`, `entry_${entry.id}`, `${entry.name} - BookWiki`);
                                }
                            }}
                        >
                            {entry.pictureUrl && (
                                <CardMedia
                                    component="img"
                                    height="200"
                                    image={resolveShortcodes(entry.pictureUrl)}
                                    alt={entry.name}
                                    sx={{ objectFit: 'cover' }}
                                />
                            )}
                            <CardContent>
                                <Typography variant="h6" gutterBottom>{entry.name}</Typography>
                                
                                {activeCategory === 'Characters' && (entry as Character).speciesId && (
                                    <Chip 
                                        label={species.find(s => s.id === (entry as Character).speciesId)?.name || 'Unknown Species'} 
                                        size="small" 
                                        color="primary" 
                                        variant="outlined"
                                        sx={{ mb: 1 }}
                                    />
                                )}

                                <Typography 
                                    variant="body2" 
                                    color="text.secondary"
                                    sx={{ 
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        display: '-webkit-box',
                                        WebkitLineClamp: 3,
                                        WebkitBoxOrient: 'vertical',
                                    }}
                                    dangerouslySetInnerHTML={{ __html: entry.description }}
                                />
                            </CardContent>
                        </Card>
                    </Grid>
                ))}
            </Grid>
        );
    };

    const renderEditor = () => {
        if (!editEntry) return null;

        return (
            <Box sx={{ p: 3 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 4, alignItems: 'center' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        <Typography variant="h4">{editEntry.id ? 'Edit' : 'Create'} {activeCategory.slice(0, -1)}</Typography>
                        {isDirty && (
                            <Chip 
                                label="Unsaved" 
                                color="warning" 
                                size="small" 
                                sx={{ height: 20, fontSize: '0.65rem', fontWeight: 'bold' }} 
                            />
                        )}
                    </Box>
                    <Stack direction="row" spacing={2}>
                        {activeCategory === 'Species & Nature' && editEntry.id && (
                            <Button
                                variant="outlined"
                                startIcon={<AccountTreeIcon />}
                                onClick={() => navigate(`/world/${storyId}/species/${editEntry.id}/taxonomy`)}
                            >
                                View Taxonomy
                            </Button>
                        )}
                        {activeCategory === 'Locations' && editEntry.id && (
                            <Button
                                variant="outlined"
                                startIcon={<AccountTreeIcon />}
                                onClick={() => navigate(`/world/${storyId}/locations/${editEntry.id}/hierarchy`)}
                            >
                                View Hierarchy
                            </Button>
                        )}
                        {editEntry.id && (
                            <Button 
                                variant="outlined" 
                                color="error" 
                                startIcon={<DeleteIcon />}
                                onClick={() => handleDelete(editEntry.id!)}
                            >
                                Delete
                            </Button>
                        )}
                        <Button variant="outlined" onClick={() => { setIsEditing(false); setEditEntry(null); }}>Cancel</Button>
                        <Button 
                            variant="contained" 
                            startIcon={<SaveIcon />}
                            onClick={handleSave}
                        >
                            Save
                        </Button>
                    </Stack>
                </Box>

                <Grid container spacing={4}>
                    {/* Left Column - Meta & Image */}
                    <Grid size={{ xs: 12, md: 4 }}>
                        <Paper sx={{ p: 3, mb: 3 }}>
                            <Box 
                                sx={{ 
                                    width: '100%', 
                                    height: 300, 
                                    bgcolor: 'action.hover', 
                                    borderRadius: 2,
                                    mb: 2,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    position: 'relative',
                                    overflow: 'hidden'
                                }}
                            >
                                {editEntry.pictureUrl ? (
                                    <img 
                                        src={resolveShortcodes(editEntry.pictureUrl)} 
                                        alt="Preview" 
                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                                    />
                                ) : (
                                    <CloudUploadIcon sx={{ fontSize: 48, color: 'text.disabled' }} />
                                )}
                                <input
                                    type="file"
                                    hidden
                                    ref={fileInputRef}
                                    onChange={handleFileUpload}
                                    accept="image/*"
                                />
                                <Box 
                                    sx={{ 
                                        position: 'absolute', 
                                        bottom: 0, 
                                        left: 0, 
                                        right: 0, 
                                        p: 1, 
                                        bgcolor: 'rgba(0,0,0,0.5)',
                                        display: 'flex',
                                        justifyContent: 'center'
                                    }}
                                >
                                    <Button 
                                        size="small" 
                                        sx={{ color: 'white' }}
                                        onClick={() => fileInputRef.current?.click()}
                                        disabled={isUploading}
                                    >
                                        {isUploading ? <CircularProgress size={20} /> : 'Change Image'}
                                    </Button>
                                </Box>
                            </Box>

                            <TextField
                                fullWidth
                                label="Name"
                                value={editEntry.name}
                                onChange={(e) => markDirty({ ...editEntry, name: e.target.value })}
                                sx={{ mb: 2 }}
                            />

                            {activeCategory === 'Locations' && (
                                <>
                                    <TextField
                                        select
                                        fullWidth
                                        label="Parent Location"
                                        value={(editEntry as Location).parentId || ''}
                                        onChange={(e) => markDirty({ ...(editEntry as Location), parentId: e.target.value ? Number(e.target.value) : undefined })}
                                        sx={{ mb: 2 }}
                                    >
                                        <MenuItem value="">None</MenuItem>
                                        {locations
                                            .filter(l => l.id !== editEntry.id)
                                            .map(l => (
                                                <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>
                                            ))
                                        }
                                    </TextField>

                                    {(editEntry as Location).parentId && (
                                        <Box sx={{ mb: 3, p: 2, bgcolor: 'action.hover', borderRadius: 2 }}>
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1, alignItems: 'center' }}>
                                                <Typography variant="subtitle2">Area Percentage</Typography>
                                                <Typography variant="h6" color="primary">{(editEntry as Location).parentAreaPercentage || 0}%</Typography>
                                            </Box>
                                            
                                            <Slider
                                                value={(editEntry as Location).parentAreaPercentage || 0}
                                                onChange={(_e, val) => {
                                                    const currentVal = val as number;
                                                    const otherChildrenArea = locations
                                                        .filter(l => l.parentId === (editEntry as Location).parentId && l.id !== editEntry.id)
                                                        .reduce((sum, l) => sum + (l.parentAreaPercentage || 0), 0);
                                                    
                                                    if (!(editEntry as Location).forceOverpartition && (otherChildrenArea + currentVal > 100)) {
                                                        markDirty({ ...(editEntry as Location), parentAreaPercentage: Math.max(0, 100 - otherChildrenArea) });
                                                        const now = Date.now();
                                                        if (now - lastErrorShownTime.current > 5000) {
                                                            error('Total area of all sub-locations cannot exceed 100% without forcing overpartition.');
                                                            lastErrorShownTime.current = now;
                                                        }
                                                    } else {
                                                        markDirty({ ...(editEntry as Location), parentAreaPercentage: currentVal });
                                                    }
                                                }}
                                                min={0}
                                                max={100}
                                                valueLabelDisplay="auto"
                                                marks={[
                                                    { value: 0, label: '0%' },
                                                    { value: 50, label: '50%' },
                                                    { value: 100, label: '100%' }
                                                ]}
                                            />
                                            
                                            <Box sx={{ mt: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                                <FormControlLabel
                                                    control={
                                                        <Switch 
                                                            size="small"
                                                            checked={!!(editEntry as Location).forceOverpartition} 
                                                            onChange={(e) => markDirty({ ...(editEntry as Location), forceOverpartition: e.target.checked })} 
                                                        />
                                                    }
                                                    label={<Typography variant="caption">Force Overpartition</Typography>}
                                                />
                                                {(() => {
                                                    const otherArea = locations
                                                        .filter(l => l.parentId === (editEntry as Location).parentId && l.id !== editEntry.id)
                                                        .reduce((sum, l) => sum + (l.parentAreaPercentage || 0), 0);
                                                    const total = otherArea + ((editEntry as Location).parentAreaPercentage || 0);
                                                    if (total > 100) {
                                                        return <Alert severity="warning" icon={false} sx={{ py: 0, px: 1, '& .MuiAlert-message': { fontSize: '0.65rem' } }}>Total: {total}%</Alert>;
                                                    }
                                                    return null;
                                                })()}
                                            </Box>
                                        </Box>
                                    )}

                                    {editEntry.id && (
                                        <Box sx={{ mt: 4 }}>
                                            <Typography variant="h6" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                <LinkIcon /> Related Locations
                                            </Typography>
                                            <Divider sx={{ mb: 2 }} />
                                            
                                            {isLocFlowLoading ? (
                                                <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
                                                    <CircularProgress size={24} />
                                                </Box>
                                            ) : (
                                                <List>
                                                    {locationFlow?.edges.map(edge => {
                                                        const otherId = edge.sourceLocationId === editEntry.id ? edge.targetLocationId : edge.sourceLocationId;
                                                        const otherLoc = locations.find(l => l.id === otherId);
                                                        const isIncoming = edge.targetLocationId === editEntry.id && !edge.isBidirectional;
                                                        
                                                        return (
                                                            <ListItem 
                                                                key={edge.id}
                                                                secondaryAction={
                                                                    <IconButton edge="end" size="small" onClick={() => handleDeleteLocLink(edge.id!)}>
                                                                        <DeleteIcon fontSize="small" />
                                                                    </IconButton>
                                                                }
                                                                sx={{ bgcolor: 'action.hover', borderRadius: 1, mb: 1 }}
                                                            >
                                                                <ListItemText 
                                                                    primary={otherLoc?.name || 'Unknown'} 
                                                                    secondary={
                                                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                                            <Tooltip title="Click to change relationship direction">
                                                                                <IconButton 
                                                                                    size="small" 
                                                                                    onClick={() => handleToggleLocLinkDirection(edge)}
                                                                                    sx={{ p: 0.25, minWidth: 0 }}
                                                                                >
                                                                                    {edge.isBidirectional ? (
                                                                                        <LinkIcon sx={{ fontSize: 16 }} />
                                                                                    ) : (
                                                                                        <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
                                                                                            {isIncoming ? '←' : '→'}
                                                                                        </Typography>
                                                                                    )}
                                                                                </IconButton>
                                                                            </Tooltip>
                                                                            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                                                                                {edge.label || 'Related'}
                                                                            </Typography>
                                                                        </Box>
                                                                    }
                                                                />
                                                            </ListItem>
                                                        );
                                                    })}
                                                    {(!locationFlow || locationFlow.edges.length === 0) && (
                                                        <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic', p: 1 }}>
                                                            No relationships defined.
                                                        </Typography>
                                                    )}
                                                </List>
                                            )}

                                            <Box sx={{ mt: 2, p: 2, border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 1 }}>
                                                <Typography variant="subtitle2" gutterBottom>Add Relationship</Typography>
                                                <TextField
                                                    select
                                                    fullWidth
                                                    size="small"
                                                    label="Target Location"
                                                    value={newLocLink.targetId}
                                                    onChange={(e) => setNewLocLink(prev => ({ ...prev, targetId: Number(e.target.value) }))}
                                                    sx={{ mb: 1.5 }}
                                                >
                                                    {locations
                                                        .filter(l => l.id !== editEntry.id)
                                                        .map(l => (
                                                            <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>
                                                        ))
                                                    }
                                                </TextField>
                                                <TextField
                                                    fullWidth
                                                    size="small"
                                                    label="Label (e.g. Near to, Trade Route)"
                                                    value={newLocLink.label}
                                                    onChange={(e) => setNewLocLink(prev => ({ ...prev, label: e.target.value }))}
                                                    sx={{ mb: 1.5 }}
                                                />
                                                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                                                    <Box sx={{ display: 'flex', gap: 0.5 }}>
                                                        <Tooltip title={newLocLink.isIncoming ? "Selected Location -> This Location" : "This Location -> Selected Location"}>
                                                            <Button 
                                                                size="small" 
                                                                variant="outlined"
                                                                onClick={() => setNewLocLink(prev => ({ ...prev, isIncoming: !prev.isIncoming }))}
                                                                disabled={newLocLink.bidirectional}
                                                            >
                                                                {newLocLink.isIncoming ? "← Incoming" : "→ Outgoing"}
                                                            </Button>
                                                        </Tooltip>
                                                        <Button 
                                                            size="small" 
                                                            variant={newLocLink.bidirectional ? "contained" : "outlined"}
                                                            onClick={() => setNewLocLink(prev => ({ ...prev, bidirectional: !prev.bidirectional, isIncoming: false }))}
                                                            startIcon={newLocLink.bidirectional ? <LinkIcon /> : <LinkOffIcon />}
                                                        >
                                                            {newLocLink.bidirectional ? "Bidirectional" : "Unidirectional"}
                                                        </Button>
                                                    </Box>
                                                    <Button 
                                                        variant="contained" 
                                                        size="small"
                                                        disabled={newLocLink.targetId === ''}
                                                        onClick={handleCreateLocLink}
                                                    >
                                                        Add
                                                    </Button>
                                                </Box>
                                            </Box>
                                        </Box>
                                    )}
                                </>
                            )}

                                                        {activeCategory === 'Characters' && (
                                                            <>
                                                                <TextField
                                                                    fullWidth
                                                                    label="Birthday / Age"
                                                                    value={(editEntry as Character).birthday}
                                                                    onChange={(e) => markDirty({ ...(editEntry as Character), birthday: e.target.value })}
                                                                    sx={{ mb: 2 }}
                                                                />
                                                                <TextField
                                                                    fullWidth
                                                                    label="Role"
                                                                    value={(editEntry as Character).role}
                                                                    onChange={(e) => markDirty({ ...(editEntry as Character), role: e.target.value })}
                                                                    sx={{ mb: 2 }}
                                                                />
                                                                <TextField
                                                                    fullWidth
                                                                    label="Social Status"
                                                                    value={(editEntry as Character).socialStatus}
                                                                    onChange={(e) => markDirty({ ...(editEntry as Character), socialStatus: e.target.value })}
                                                                    sx={{ mb: 2 }}
                                                                />
                            
                                                                <TextField
                                                                    select
                                                                    fullWidth
                                                                    label="Species / Race"
                                                                    value={(editEntry as Character).speciesId || ''}
                                                                    onChange={(e) => markDirty({ ...(editEntry as Character), speciesId: (e.target.value as any) || undefined })}
                                                                    sx={{ mb: 2 }}
                                                                >
                                                                    <MenuItem value="">Unknown</MenuItem>
                                                                    {species.map(s => (
                                                                        <MenuItem key={s.id} value={s.id}>{s.name} ({s.category})</MenuItem>
                                                                    ))}
                                                                </TextField>
                                                                
                                                                <Typography variant="subtitle2" sx={{ mb: 1 }}>Traits</Typography>
                                                                <Box sx={{ mb: 2 }}>
                                                                    <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1, mb: 1 }}>
                                                                        {(editEntry as Character).traits?.map((trait: string, i: number) => (
                                                                            <Chip key={i} label={trait} onDelete={() => removeTrait(i)} size="small" />
                                                                        ))}
                                                                    </Stack>
                                                                    <TextField
                                                                        size="small"
                                                                        fullWidth
                                                                        placeholder="Add trait and press Enter"
                                                                        value={newTrait}
                                                                        onChange={(e) => setNewTrait(e.target.value)}
                                                                        onKeyDown={(e) => e.key === 'Enter' && addTrait()}
                                                                    />
                                                                </Box>
                                                            </>
                                                        )}
                            
                                                        {activeCategory === 'Species & Nature' && (
                                                            <>
                                                                <TextField
                                                                    select
                                                                    fullWidth
                                                                    label="Category"
                                                                    value={(editEntry as Species).category}
                                                                    onChange={(e) => markDirty({ ...(editEntry as Species), category: e.target.value as any })}
                                                                    sx={{ mb: 2 }}
                                                                >
                                                                    <MenuItem value="SPECIES">Species</MenuItem>
                                                                    <MenuItem value="RACE">Race</MenuItem>
                                                                    <MenuItem value="FLORA">Flora</MenuItem>
                                                                    <MenuItem value="FAUNA">Fauna</MenuItem>
                                                                </TextField>
                            
                                                                <TextField
                                                                    select
                                                                    fullWidth
                                                                    label="Parent Species"
                                                                    value={(editEntry as Species).parentId || ''}
                                                                    onChange={(e) => markDirty({ ...(editEntry as Species), parentId: (e.target.value as any) || undefined })}
                                                                    sx={{ mb: 2 }}
                                                                >
                                                                    <MenuItem value="">None</MenuItem>
                                                                    {species
                                                                        .filter(s => s.id !== editEntry.id && s.category === 'SPECIES')
                                                                        .map(s => (
                                                                            <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>
                                                                        ))
                                                                    }
                                                                </TextField>
                            
                                                                <TextField
                                                                    select
                                                                    fullWidth
                                                                    label="Habitat (Location)"
                                                                    value={(editEntry as Species).habitatId || ''}
                                                                    onChange={(e) => markDirty({ ...(editEntry as Species), habitatId: (e.target.value as any) || undefined })}
                                                                    sx={{ mb: 2 }}
                                                                >
                                                                    <MenuItem value="">Unknown</MenuItem>
                                                                    {locations.map(loc => (
                                                                        <MenuItem key={loc.id} value={loc.id}>{loc.name}</MenuItem>
                                                                    ))}
                                                                </TextField>
                            
                                                                <TextField
                                                                    fullWidth
                                                                    label="Lifespan"
                                                                    value={(editEntry as Species).lifespan || ''}
                                                                    onChange={(e) => markDirty({ ...(editEntry as Species), lifespan: e.target.value })}
                                                                    sx={{ mb: 2 }}
                                                                />
                                                                <TextField
                                                                    fullWidth
                                                                    label="Average Size"
                                                                    value={(editEntry as Species).averageSize || ''}
                                                                    onChange={(e) => markDirty({ ...(editEntry as Species), averageSize: e.target.value })}
                                                                    sx={{ mb: 2 }}
                                                                />
                                                                <TextField
                                                                    fullWidth
                                                                    label="Diet"
                                                                    value={(editEntry as Species).diet || ''}
                                                                    onChange={(e) => markDirty({ ...(editEntry as Species), diet: e.target.value })}    
                                                                    sx={{ mb: 2 }}
                                                                />

                                                                {editEntry.id && (
                                                                    <Box sx={{ mt: 4 }}>
                                                                        <Typography variant="h6" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                                            <LinkIcon /> Related Species
                                                                        </Typography>
                                                                        <Divider sx={{ mb: 2 }} />
                                                                                                                                          {isFlowLoading ? (
                                                                            <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
                                                                                <CircularProgress size={24} />
                                                                            </Box>
                                                                        ) : (
                                                                            <List>
                                                                                {speciesFlow?.edges.map(edge => {
                                                                                    const otherId = edge.sourceSpeciesId === editEntry.id ? edge.targetSpeciesId : edge.sourceSpeciesId;
                                                                                    const otherSpecies = species.find(s => s.id === otherId);
                                                                                    const isIncoming = edge.targetSpeciesId === editEntry.id && !edge.isBidirectional;
 
                                                                                    return (
                                                                                        <ListItem
                                                                                            key={edge.id}
                                                                                            secondaryAction={
                                                                                                <IconButton edge="end" size="small" onClick={() => handleDeleteLink(edge.id!)}>
                                                                                                    <DeleteIcon fontSize="small" />
                                                                                                </IconButton>
                                                                                            }
                                                                                            sx={{ bgcolor: 'action.hover', borderRadius: 1, mb: 1 }}
                                                                                        >
                                                                                            <ListItemText
                                                                                                primary={otherSpecies?.name || 'Unknown'}
                                                                                                secondary={
                                                                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                                                                        <Tooltip title="Click to change relationship direction">
                                                                                                            <IconButton 
                                                                                                                size="small" 
                                                                                                                onClick={() => handleToggleLinkDirection(edge)}
                                                                                                                sx={{ p: 0.25, minWidth: 0 }}
                                                                                                            >
                                                                                                                {edge.isBidirectional ? (
                                                                                                                    <LinkIcon sx={{ fontSize: 16 }} />
                                                                                                                ) : (
                                                                                                                    <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
                                                                                                                        {isIncoming ? '←' : '→'}
                                                                                                                    </Typography>
                                                                                                                )}
                                                                                                            </IconButton>
                                                                                                        </Tooltip>
                                                                                                        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                                                                                                            {edge.label || 'Related'}
                                                                                                        </Typography>
                                                                                                    </Box>
                                                                                                }
                                                                                            />
                                                                                        </ListItem>
                                                                                    );
                                                                                })}
                                                                                {(!speciesFlow || speciesFlow.edges.length === 0) && (
                                                                                    <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic', p: 1 }}>
                                                                                        No relationships defined.
                                                                                    </Typography>
                                                                                )}
                                                                            </List>
                                                                        )}

                                                                        <Box sx={{ mt: 2, p: 2, border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 1 }}>
                                                                            <Typography variant="subtitle2" gutterBottom>Add Relationship</Typography>
                                                                            <TextField
                                                                                select
                                                                                fullWidth
                                                                                size="small"
                                                                                label="Target Species"
                                                                                value={newLink.targetId}
                                                                                onChange={(e) => setNewLink(prev => ({ ...prev, targetId: Number(e.target.value) }))}
                                                                                sx={{ mb: 1.5 }}
                                                                            >
                                                                                {species
                                                                                    .filter(s => s.id !== editEntry.id)
                                                                                    .map(s => (
                                                                                        <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>
                                                                                    ))
                                                                                }
                                                                            </TextField>
                                                                            <TextField
                                                                                fullWidth
                                                                                size="small"
                                                                                label="Label (e.g. Evolves to)"
                                                                                value={newLink.label}
                                                                                onChange={(e) => setNewLink(prev => ({ ...prev, label: e.target.value }))}
                                                                                sx={{ mb: 1.5 }}
                                                                            />
                                                                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                                                                                <Box sx={{ display: 'flex', gap: 0.5 }}>
                                                                                    <Tooltip title={newLink.isIncoming ? "Selected Species -> This Species" : "This Species -> Selected Species"}>
                                                                                        <Button 
                                                                                            size="small" 
                                                                                            variant="outlined"
                                                                                            onClick={() => setNewLink(prev => ({ ...prev, isIncoming: !prev.isIncoming }))}
                                                                                            disabled={newLink.bidirectional}
                                                                                        >
                                                                                            {newLink.isIncoming ? "← Incoming" : "→ Outgoing"}
                                                                                        </Button>
                                                                                    </Tooltip>
                                                                                    <Button 
                                                                                        size="small" 
                                                                                        variant={newLink.bidirectional ? "contained" : "outlined"}
                                                                                        onClick={() => setNewLink(prev => ({ ...prev, bidirectional: !prev.bidirectional, isIncoming: false }))}
                                                                                        startIcon={newLink.bidirectional ? <LinkIcon /> : <LinkOffIcon />}
                                                                                    >
                                                                                        {newLink.bidirectional ? "Bidirectional" : "Unidirectional"}
                                                                                    </Button>
                                                                                </Box>
                                                                                <Button 
                                                                                    variant="contained" 
                                                                                    size="small"
                                                                                    disabled={newLink.targetId === ''}
                                                                                    onClick={handleCreateLink}
                                                                                >
                                                                                    Add
                                                                                </Button>
                                                                            </Box>
                                                                        </Box>
                                                                    </Box>
                                                                )}
                                                            </>
                                                        )}
                                                        {activeCategory === 'Lore' && (
                                <>
                                    <Typography variant="subtitle2" sx={{ mb: 1 }}>Lore Categories</Typography>
                                    <Box sx={{ mb: 2 }}>
                                        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1, mb: 1 }}>
                                            {(editEntry as Lore).categories?.map((cat: string, i: number) => (
                                                <Chip key={i} label={cat} onDelete={() => {
                                                    const loreEntry = editEntry as Lore;
                                                    const newCats = [...loreEntry.categories];
                                                    newCats.splice(i, 1);
                                                    markDirty({ ...loreEntry, categories: newCats });
                                                }} size="small" />
                                            ))}
                                        </Stack>
                                        <TextField
                                            size="small"
                                            fullWidth
                                            placeholder="Add category and press Enter"
                                            value={newTrait}
                                            onChange={(e) => setNewTrait(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' && newTrait.trim()) {
                                                    const loreEntry = editEntry as Lore;
                                                    markDirty({
                                                        ...loreEntry,
                                                        categories: [...(loreEntry.categories || []), newTrait.trim()]
                                                    });
                                                    setNewTrait('');
                                                }
                                            }}
                                        />
                                    </Box>
                                </>
                            )}
                        </Paper>
                    </Grid>

                    {/* Right Column - Rich Text Fields */}
                    <Grid size={{ xs: 12, md: 8 }}>
                        <Paper sx={{ p: 3, mb: 3 }}>
                            <Typography variant="h6" gutterBottom>Description / Backstory</Typography>
                            <RichTextEditor 
                                key={activeCategory + (editEntry.id || 'new')}
                                content={editEntry.description} 
                                placeholder={`Write a description for this ${activeCategory.slice(0, -1).toLowerCase()}...`}
                                characters={characters}
                                locations={locations}
                                species={species}
                                items={items}
                                lore={lore}
                                onChange={(html) => markDirty({ ...editEntry, description: html })}
                                onMentionClick={handleMentionClick}
                                minHeight={300}
                                onSave={handleSave}
                                settings={settings}
                            />
                        </Paper>

                        {activeCategory === 'Characters' && (
                            <Paper sx={{ p: 3, mb: 3 }}>
                                <Typography variant="h6" gutterBottom>Appearance</Typography>
                                <RichTextEditor 
                                    key={`appearance-${editEntry.id || 'new'}`}
                                    content={(editEntry as Character).appearance} 
                                    placeholder="Describe appearance..."
                                    characters={characters}
                                    locations={locations}
                                    species={species}
                                    items={items}
                                    lore={lore}
                                    onChange={(html) => markDirty({ ...(editEntry as Character), appearance: html })}
                                    onMentionClick={handleMentionClick}
                                    minHeight={200}
                                    onSave={handleSave}
                                    settings={settings}
                                />
                            </Paper>
                        )}

                        {activeCategory === 'Locations' && (
                            <>
                                <Paper sx={{ p: 3, mb: 3 }}>
                                    <Typography variant="h6" gutterBottom>Where is it?</Typography>
                                    <RichTextEditor 
                                        key={`where-${editEntry.id || 'new'}`}
                                        content={(editEntry as Location).whereItIs} 
                                        placeholder="Where is this location located?"
                                        characters={characters}
                                        locations={locations}
                                        species={species}
                                        items={items}
                                        lore={lore}
                                        onChange={(html) => markDirty({ ...(editEntry as Location), whereItIs: html })}
                                        onMentionClick={handleMentionClick}
                                        minHeight={150}
                                        onSave={handleSave}
                                        settings={settings}
                                    />
                                </Paper>
                                <Paper sx={{ p: 3, mb: 3 }}>
                                    <Typography variant="h6" gutterBottom>Important Details</Typography>
                                    <RichTextEditor 
                                        key={`details-${editEntry.id || 'new'}`}
                                        content={(editEntry as Location).details} 
                                        placeholder="Important details (e.g. why is it important, when was it built)..."
                                        characters={characters}
                                        locations={locations}
                                        species={species}
                                        items={items}
                                        lore={lore}
                                        onChange={(html) => markDirty({ ...(editEntry as Location), details: html })}
                                        onMentionClick={handleMentionClick}
                                        minHeight={200}
                                        onSave={handleSave}
                                        settings={settings}
                                    />
                                </Paper>
                            </>
                        )}

                        {/* Custom Sections */}
                        {editEntry.customSections?.map((section: Section, index: number) => (
                            <Paper key={index} sx={{ p: 3, mb: 3, position: 'relative' }}>
                                <IconButton 
                                    size="small" 
                                    sx={{ position: 'absolute', top: 8, right: 8 }}
                                    onClick={() => removeSection(index)}
                                >
                                    <DeleteIcon fontSize="small" />
                                </IconButton>
                                
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
                                    <TextField
                                        variant="standard"
                                        fullWidth
                                        value={section.title}
                                        onChange={(e) => updateSection(index, 'title', e.target.value)}
                                        sx={{ '& .MuiInput-root': { fontSize: '1.25rem', fontWeight: 600 } }}
                                    />
                                    {section.inheritedFromSectionId && (
                                        <Tooltip title="Inherited from parent. You can edit values here without affecting the master template.">
                                            <Chip 
                                                icon={<AccountTreeIcon sx={{ fontSize: '14px !important' }} />}
                                                label="Inherited" 
                                                size="small" 
                                                variant="outlined"
                                                color="info"
                                            />
                                        </Tooltip>
                                    )}
                                </Box>

                                {activeCategory === 'Species & Nature' && (
                                    <Box sx={{ mb: 2 }}>
                                        <FormControlLabel
                                            control={
                                                <Switch 
                                                    size="small"
                                                    checked={!!section.isInheritable} 
                                                    onChange={(e) => {
                                                        const newValue = e.target.checked;
                                                        if (!newValue && section.id) {
                                                            setDepropagateDialog({ open: true, sectionId: section.id });
                                                        }
                                                        updateSection(index, 'isInheritable', newValue as any);
                                                    }} 
                                                />
                                            }
                                            label={<Typography variant="caption">Make Inheritable Template for Sub-Species</Typography>}
                                        />
                                    </Box>
                                )}

                                <RichTextEditor 
                                    key={`section-${index}-${editEntry.id || 'new'}`}
                                    content={section.content} 
                                    placeholder={`Details for ${section.title}...`}
                                    characters={characters}
                                    locations={locations}
                                    species={species}
                                    items={items}
                                    lore={lore}
                                    onChange={(html) => updateSection(index, 'content', html)}
                                    onMentionClick={handleMentionClick}
                                    minHeight={200}
                                    onSave={handleSave}
                                    settings={settings}
                                />
                            </Paper>
                        ))}

                        <Button 
                            fullWidth 
                            variant="outlined" 
                            startIcon={<AddIcon />} 
                            onClick={addSection}
                            sx={{ py: 2, borderStyle: 'dashed' }}
                        >
                            Add Custom Section
                        </Button>
                    </Grid>
                </Grid>
            </Box>
        );
    };

    const isPopup = new URLSearchParams(location.search).get('popup') === 'true';

    return (
        <ThemeProvider theme={darkTheme}>
            <CssBaseline />
            <Box sx={{ display: 'flex', height: '100%', bgcolor: 'background.default', overflow: 'hidden' }}>
                {!isPopup && (
                    <Drawer
                        variant="permanent"
                        sx={{
                            width: drawerWidth,
                            flexShrink: 0,
                            '& .MuiDrawer-paper': {
                                width: drawerWidth,
                                boxSizing: 'border-box',
                                bgcolor: 'background.paper',
                                borderRight: '1px solid rgba(255,255,255,0.1)',
                                position: 'relative',
                                height: '100%'
                            },
                        }}
                    >
                        <Toolbar>
                            <IconButton onClick={() => navigate('/stories')} sx={{ mr: 1 }}>
                                <ArrowBackIcon />
                            </IconButton>
                            <Typography variant="h6" noWrap component="div">BookWiki</Typography>
                        </Toolbar>
                        <Divider />
                        <List sx={{ px: 1, py: 2 }}>
                            {categories.map((cat) => (
                                <ListItem key={cat.name} disablePadding sx={{ mb: 1 }}>
                                    <ListItemButton 
                                        selected={activeCategory === cat.name}
                                        onClick={() => {
                                            setActiveCategory(cat.name);
                                            setIsEditing(false);
                                            setEditEntry(null);
                                        }}
                                        sx={{ 
                                            borderRadius: 2,
                                            '&.Mui-selected': {
                                                bgcolor: 'primary.main',
                                                color: 'primary.contrastText',
                                                '&:hover': { bgcolor: 'primary.dark' },
                                                '& .MuiListItemIcon-root': { color: 'inherit' }
                                            }
                                        }}
                                    >
                                        <ListItemIcon>{cat.icon}</ListItemIcon>
                                        <ListItemText primary={cat.name} />
                                    </ListItemButton>
                                </ListItem>
                            ))}
                        </List>
                    </Drawer>
                )}

                <Box component="main" sx={{ flexGrow: 1, height: '100%', position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                    <AppBar position="sticky" sx={{ bgcolor: 'background.paper', color: 'text.primary', boxShadow: 'none', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                        <Toolbar>
                            <Grid container alignItems="center" spacing={2} sx={{ width: '100%' }}>
                                <Grid size="grow">
                                    <Typography variant="h5" sx={{ fontWeight: 700 }}>
                                        {activeCategory}
                                    </Typography>
                                </Grid>
                                <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                                    <Autocomplete
                                        key={activeCategory} // Force re-mount on category change to clear search state
                                        fullWidth
                                        size="small"
                                        options={
                                            activeCategory === 'Characters' ? characters :
                                            activeCategory === 'Locations' ? locations :
                                            activeCategory === 'Species & Nature' ? species :
                                            activeCategory === 'Items' ? items :
                                            activeCategory === 'Lore' ? lore : []
                                        }
                                        getOptionLabel={(option) => option.name}
                                        onChange={onSearchChange}
                                        renderInput={(params) => (
                                            <TextField 
                                                {...params} 
                                                placeholder={`Search in ${activeCategory}...`} 
                                                InputProps={{
                                                    ...params.InputProps,
                                                    startAdornment: (
                                                        <InputAdornment position="start">
                                                            <AddIcon />
                                                        </InputAdornment>
                                                    )
                                                }}
                                            />
                                        )}
                                    />
                                </Grid>
                            </Grid>
                        </Toolbar>
                    </AppBar>

                    <Box sx={{ p: 4, flexGrow: 1, overflowY: 'auto' }}>
                        {isLoading ? (
                            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 10 }}>
                                <CircularProgress />
                            </Box>
                        ) : (
                            isEditing ? renderEditor() : renderList()
                        )}
                    </Box>

                    {!isEditing && (
                        <Fab 
                            color="primary" 
                            aria-label="add" 
                            sx={{ position: 'fixed', bottom: 32, right: 32 }}
                            onClick={handleCreateNew}
                        >
                            <AddIcon />
                        </Fab>
                    )}
                </Box>
            </Box>

            <Dialog open={depropagateDialog.open} onClose={() => handleDepropagate('NONE')}>
                <DialogTitle>Disable Inheritance?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        You are disabling inheritance for this section. How would you like to handle existing copies in child species?
                    </DialogContentText>
                </DialogContent>
                <DialogActions sx={{ flexDirection: 'column', alignItems: 'stretch', p: 3, gap: 1 }}>
                    <Button 
                        variant="contained" 
                        color="error" 
                        onClick={() => handleDepropagate('ALL')}
                    >
                        Remove ALL inherited copies
                    </Button>
                    <Button 
                        variant="outlined" 
                        color="warning" 
                        onClick={() => handleDepropagate('UNEDITED')}
                    >
                        Remove UNEDITED copies only
                    </Button>
                    <Button 
                        variant="outlined" 
                        onClick={() => handleDepropagate('NONE')}
                    >
                        Keep all (stop syncing)
                    </Button>
                </DialogActions>
            </Dialog>
        </ThemeProvider>
    );
};

export default Worldbuilding;
