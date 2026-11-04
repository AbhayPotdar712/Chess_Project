from app.core.database import Base, engine
from app.models import (
    Player,
    Game,
    Move,
    Opening,
    EngineEvaluation,
)

Base.metadata.create_all(bind=engine)

print("Chess Intelligence database tables created successfully!")