from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.routing import APIRoute
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.schemas import AuthResponse, LoginRequest
from app.services import household_service
from app.services.household_service import (
    HouseholdNotFoundError,
    InvalidCredentialsError,
    MemberNotFoundError,
    RateLimitExceededError,
)


class AuthRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()
        async def custom_handler(request: Request) -> Response:
            try:
                return await handler(request)
            except (HouseholdNotFoundError, MemberNotFoundError) as e:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
            except InvalidCredentialsError as e:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail=str(e),
                    headers={"WWW-Authenticate": "Bearer"},
                )
            except RateLimitExceededError as e:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=str(e),
                    headers={"Retry-After": str(e.retry_after)},
                )
            except ValueError as e:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
        return custom_handler


router = APIRouter(prefix="/api/v1/auth", tags=["auth"], route_class=AuthRoute)


@router.post("/login", response_model=AuthResponse, status_code=status.HTTP_200_OK)
async def login(data: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    return await household_service.login_member(db=db, data=data, client_ip=client_ip)
